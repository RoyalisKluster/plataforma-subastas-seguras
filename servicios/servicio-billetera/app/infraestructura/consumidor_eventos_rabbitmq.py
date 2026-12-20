"""
ADAPTADOR PRIMARIO DE MENSAJERIA: CONSUMIDOR RABBITMQ DE COREOGRAFIA SAGA
Escucha `subasta.postor.superado` y `subasta.cerrada.adjudicada` en `eventos.subastas`.
"""
import json
import logging
import threading
import time
from typing import Optional
import pika

from app.aplicacion.servicio_billetera import ServicioAplicacionBilletera

registro = logging.getLogger("billetera.rabbitmq")


def procesar_mensaje_evento(cuerpo_bytes: bytes, servicio: ServicioAplicacionBilletera) -> None:
    evento = json.loads(cuerpo_bytes.decode("utf-8"))
    datos = evento.get("datos") if isinstance(evento.get("datos"), dict) else evento
    tipo = evento.get("tipoEvento") or datos.get("tipoEvento")

    if tipo == "subasta.postor.superado":
        subasta_id = str(datos.get("subastaId") or "")
        retencion_id = str(datos.get("retencionId") or "")
        if not subasta_id or not retencion_id:
            raise ValueError("El evento subasta.postor.superado requiere subastaId y retencionId.")
        servicio.procesar_evento_postor_superado(subasta_id=subasta_id, retencion_id=retencion_id)
        return

    if tipo == "subasta.cerrada.adjudicada":
        subasta_id = str(datos.get("subastaId") or "")
        vendedor_id = str(datos.get("vendedorId") or "")
        ganador_id = str(datos.get("postorId") or datos.get("ganadorId") or "")
        retencion_id = str(datos.get("retencionId") or datos.get("retencionGanadoraId") or "")
        monto_final = float(datos.get("montoFinal") or datos.get("precioFinalAdjudicacion") or 0)
        if not subasta_id or not vendedor_id or not ganador_id or not retencion_id or monto_final <= 0:
            raise ValueError("El evento subasta.cerrada.adjudicada no contiene los datos de liquidacion completos.")
        servicio.liquidar_cierre_subasta(
            subasta_id=subasta_id,
            vendedor_id=vendedor_id,
            ganador_id=ganador_id,
            retencion_id=retencion_id,
            monto_final=monto_final,
        )
        return


class ConsumidorEventosBilleteraRabbitMQ:
    def __init__(self, url_amqp: str, servicio: ServicioAplicacionBilletera) -> None:
        if not url_amqp:
            raise RuntimeError("La variable RABBITMQ_URL es obligatoria.")
        self._url_amqp = url_amqp
        self._servicio = servicio
        self._detener = threading.Event()
        self._hilo: Optional[threading.Thread] = None

    def iniciar_en_segundo_plano(self) -> None:
        self._hilo = threading.Thread(
            target=self._bucle_consumo, name="consumidor-billetera-rabbitmq", daemon=True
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
                canal.queue_declare(queue="billetera.eventos", durable=True)
                canal.queue_bind(
                    queue="billetera.eventos",
                    exchange="eventos.subastas",
                    routing_key="subasta.postor.superado",
                )
                canal.queue_bind(
                    queue="billetera.eventos",
                    exchange="eventos.subastas",
                    routing_key="subasta.cerrada.adjudicada",
                )
                canal.basic_qos(prefetch_count=1)
                registro.info("[BILLETERA-RABBITMQ] Escuchando eventos Saga en cola 'billetera.eventos'.")

                for metodo, _propiedades, cuerpo in canal.consume("billetera.eventos", inactivity_timeout=1.0):
                    if self._detener.is_set():
                        break
                    if metodo is None or cuerpo is None:
                        continue
                    try:
                        procesar_mensaje_evento(cuerpo, self._servicio)
                        canal.basic_ack(delivery_tag=metodo.delivery_tag)
                    except (json.JSONDecodeError, ValueError) as err_formato:
                        registro.error("[BILLETERA-RABBITMQ] Mensaje descartado por formato invalido: %s", err_formato)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=False)
                    except Exception as err_proc:
                        registro.exception("[BILLETERA-RABBITMQ] Error transitorio procesando evento: %s", err_proc)
                        canal.basic_nack(delivery_tag=metodo.delivery_tag, requeue=True)
            except Exception as err_con:
                if not self._detener.is_set():
                    registro.warning("[BILLETERA-RABBITMQ] Reintentando conexion en 3s: %s", err_con)
                    time.sleep(3)
            finally:
                if conexion is not None and conexion.is_open:
                    try:
                        conexion.close()
                    except Exception:
                        pass
