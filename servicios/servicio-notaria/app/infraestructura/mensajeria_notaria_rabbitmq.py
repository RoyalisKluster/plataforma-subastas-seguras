"""
ADAPTADOR RABBITMQ EXCLUSIVO DE NOTARIA CRIPTOGRAFICA
Consume `subasta.puja.registrada` y `subasta.cerrada.adjudicada` en cola `notaria.eventos`.
"""
import json
import logging
import threading
import time
from typing import Optional
import pika

from app.aplicacion.servicio_notaria import ServicioAplicacionNotaria

registro = logging.getLogger("notaria.rabbitmq")


def procesar_evento_notaria(cuerpo_bytes: bytes, servicio: ServicioAplicacionNotaria) -> None:
    evento = json.loads(cuerpo_bytes.decode("utf-8"))
    datos = evento.get("datos") if isinstance(evento.get("datos"), dict) else evento
    tipo = evento.get("tipoEvento") or datos.get("tipoEvento")

    if tipo == "subasta.puja.registrada":
        subasta_id = str(datos.get("subastaId") or "")
        postor_id = str(datos.get("postorId") or "")
        monto = float(datos.get("monto") if datos.get("monto") is not None else datos.get("montoPuja") or 0)
        if not subasta_id or not postor_id or monto <= 0:
            raise ValueError("El evento subasta.puja.registrada carece de campos obligatorios.")
        servicio.registrar_puja_en_cadena(
            subasta_id=subasta_id,
            bien_id=str(datos.get("bienId") or ""),
            postor_id=postor_id,
            monto=monto,
            marca_tiempo=str(evento.get("fechaEvento") or datos.get("fechaEvento") or ""),
        )
        return

    if tipo == "subasta.cerrada.adjudicada":
        subasta_id = str(datos.get("subastaId") or "")
        if not subasta_id:
            raise ValueError("El evento subasta.cerrada.adjudicada requiere subastaId.")
        ganador_id = datos.get("postorId") or datos.get("ganadorId")
        monto_final = float(
            datos.get("montoFinal")
            if datos.get("montoFinal") is not None
            else datos.get("precioFinalAdjudicacion") or 0
        )
        servicio.sellar_cierre_subasta(
            subasta_id=subasta_id,
            bien_id=str(datos.get("bienId") or ""),
            ganador_id=str(ganador_id) if ganador_id else None,
            monto_final=monto_final,
            fecha_cierre=str(evento.get("fechaEvento") or datos.get("fechaCierre") or ""),
        )


class ConsumidorNotariaRabbitMQ:
    def __init__(self, url_amqp: str, servicio: ServicioAplicacionNotaria) -> None:
        if not url_amqp:
            raise RuntimeError("La variable RABBITMQ_URL es obligatoria.")
        self._url_amqp = url_amqp
        self._servicio = servicio
        self._detener = threading.Event()
        self._hilo: Optional[threading.Thread] = None

    def iniciar_en_segundo_plano(self) -> None:
        self._hilo = threading.Thread(
            target=self._bucle_consumo, name="consumidor-notaria-rabbitmq", daemon=True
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
                canal.queue_declare(queue="notaria.eventos", durable=True)
                canal.queue_bind(
                    queue="notaria.eventos",
                    exchange="eventos.subastas",
                    routing_key="subasta.puja.registrada",
                )
                canal.queue_bind(
                    queue="notaria.eventos",
                    exchange="eventos.subastas",
                    routing_key="subasta.cerrada.adjudicada",
                )
                canal.basic_qos(prefetch_count=1)
                registro.info("[NOTARIA-RABBITMQ] Escuchando eventos en cola 'notaria.eventos'.")

                for metodo, _propiedades, cuerpo in canal.consume(
                    "notaria.eventos", inactivity_timeout=1.0
                ):
                    if self._detener.is_set():
                        break
                    if metodo is None or cuerpo is None:
                        continue
                    try:
                        procesar_evento_notaria(cuerpo, self._servicio)
                        canal.basic_ack(delivery_tag=metodo.delivery_tag)
                    except (json.JSONDecodeError, ValueError) as err_formato:
                        registro.error("[NOTARIA-RABBITMQ] Evento invalido descartado: %s", err_formato)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=False)
                    except Exception as err_proc:
                        registro.exception("[NOTARIA-RABBITMQ] Error procesando evento: %s", err_proc)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=True)
            except Exception as err_con:
                if not self._detener.is_set():
                    registro.warning("[NOTARIA-RABBITMQ] Reintentando conexion en 3s: %s", err_con)
                    time.sleep(3)
            finally:
                if conexion is not None and conexion.is_open:
                    try:
                        conexion.close()
                    except Exception:
                        pass
