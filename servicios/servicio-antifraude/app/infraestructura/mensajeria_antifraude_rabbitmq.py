"""
ADAPTADORES RABBITMQ EXCLUSIVOS DE DETECCION ANTIFRAUDE
- Consume `subasta.puja.registrada` en cola `antifraude.eventos`.
- Publica `antifraude.alerta.congelamiento` hacia `eventos.subastas`.
"""
import json
import logging
import threading
import time
from typing import Optional
import pika

from app.aplicacion.servicio_antifraude import (
    ComandoEvaluarPujaRegistrada,
    ServicioAplicacionAntifraude,
)
from app.dominio.antifraude import AlertaFraudeDominio, PublicadorAlertasFraudePuerto

registro = logging.getLogger("antifraude.rabbitmq")


class PublicadorAlertasRabbitMQ(PublicadorAlertasFraudePuerto):
    def __init__(self, url_amqp: str) -> None:
        if not url_amqp:
            raise RuntimeError("La variable RABBITMQ_URL es obligatoria.")
        self._url_amqp = url_amqp

    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        parametros = pika.URLParameters(self._url_amqp)
        conexion = pika.BlockingConnection(parametros)
        try:
            canal = conexion.channel()
            canal.exchange_declare(exchange="eventos.subastas", exchange_type="topic", durable=True)
            carga = {
                "tipoEvento": "antifraude.alerta.congelamiento",
                "alertaId": alerta.alerta_id,
                "subastaId": alerta.subasta_id,
                "postorSospechosoId": alerta.postor_sospechoso_id,
                "vendedorId": alerta.vendedor_id,
                "puntajeRiesgo": alerta.puntaje_riesgo,
                "motivos": alerta.reglas_activadas,
                "fechaEvento": alerta.fecha_deteccion,
            }
            canal.basic_publish(
                exchange="eventos.subastas",
                routing_key="antifraude.alerta.congelamiento",
                body=json.dumps(carga).encode("utf-8"),
                properties=pika.BasicProperties(content_type="application/json", delivery_mode=2),
            )
            registro.warning(
                "[ANTIFRAUDE-RABBITMQ] Emitida alerta de congelamiento para subasta %s (riesgo=%d)",
                alerta.subasta_id,
                alerta.puntaje_riesgo,
            )
        finally:
            if conexion.is_open:
                conexion.close()


def procesar_evento_antifraude(cuerpo_bytes: bytes, servicio: ServicioAplicacionAntifraude) -> None:
    evento = json.loads(cuerpo_bytes.decode("utf-8"))
    datos = evento.get("datos") if isinstance(evento.get("datos"), dict) else evento
    tipo = evento.get("tipoEvento") or datos.get("tipoEvento")

    if tipo != "subasta.puja.registrada":
        return

    subasta_id = str(datos.get("subastaId") or "")
    postor_id = str(datos.get("postorId") or "")
    vendedor_id = str(datos.get("vendedorId") or "")
    if not subasta_id or not postor_id:
        raise ValueError("El evento subasta.puja.registrada carece de subastaId o postorId.")

    servicio.procesar_puja_registrada(
        ComandoEvaluarPujaRegistrada(
            subasta_id=subasta_id,
            vendedor_id=vendedor_id,
            postor_id=postor_id,
            origen=str(datos.get("origen") or "MANUAL"),
            marca_tiempo=str(evento.get("fechaEvento") or datos.get("fechaEvento") or ""),
            huella_postor=str(datos.get("huellaDispositivo") or datos.get("ipOrigen") or ""),
            huella_vendedor=str(datos.get("huellaVendedor") or ""),
        )
    )


class ConsumidorAntifraudeRabbitMQ:
    def __init__(self, url_amqp: str, servicio: ServicioAplicacionAntifraude) -> None:
        if not url_amqp:
            raise RuntimeError("La variable RABBITMQ_URL es obligatoria.")
        self._url_amqp = url_amqp
        self._servicio = servicio
        self._detener = threading.Event()
        self._hilo: Optional[threading.Thread] = None

    def iniciar_en_segundo_plano(self) -> None:
        self._hilo = threading.Thread(
            target=self._bucle_consumo, name="consumidor-antifraude-rabbitmq", daemon=True
        )
        self._hilo.start()

    def detener(self) -> None:
        self._detener.set()

    def _bucle_consumo(self) -> None:
        while not self._detener.is_set():
            conexion = None
            try:
                parametros = pika.URLParameters(self._url_amqp)
                parametros.heartbeat = 30
                conexion = pika.BlockingConnection(parametros)
                canal = conexion.channel()
                canal.exchange_declare(exchange="eventos.subastas", exchange_type="topic", durable=True)
                canal.queue_declare(queue="antifraude.eventos", durable=True)
                canal.queue_bind(
                    queue="antifraude.eventos",
                    exchange="eventos.subastas",
                    routing_key="subasta.puja.registrada",
                )
                canal.basic_qos(prefetch_count=1)
                registro.info("[ANTIFRAUDE-RABBITMQ] Escuchando eventos en cola 'antifraude.eventos'.")

                for metodo, _propiedades, cuerpo in canal.consume(
                    "antifraude.eventos", inactivity_timeout=1.0
                ):
                    if self._detener.is_set():
                        break
                    if metodo is None or cuerpo is None:
                        continue
                    try:
                        procesar_evento_antifraude(cuerpo, self._servicio)
                        canal.basic_ack(delivery_tag=metodo.delivery_tag)
                    except (json.JSONDecodeError, ValueError) as err_formato:
                        registro.error("[ANTIFRAUDE-RABBITMQ] Evento invalido descartado: %s", err_formato)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=False)
                    except Exception as err_proc:
                        registro.exception("[ANTIFRAUDE-RABBITMQ] Error procesando evento: %s", err_proc)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=True)
            except Exception as err_con:
                if not self._detener.is_set():
                    registro.warning("[ANTIFRAUDE-RABBITMQ] Reintentando conexion en 3s: %s", err_con)
                    time.sleep(3)
            finally:
                if conexion is not None and conexion.is_open:
                    try:
                        conexion.close()
                    except Exception:
                        pass
