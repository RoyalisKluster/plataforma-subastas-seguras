"""
PUNTO DE ARRANQUE: SERVICIO DE BILLETERA Y GARANTIAS ESCROW (MS-3)
Arquitectura Hexagonal en Python + FastAPI + PostgreSQL + RabbitMQ.
"""
from contextlib import asynccontextmanager
import os
from typing import Optional
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.dominio.billetera import (
    EstadoRetencionInvalidoExcepcion,
    FondosInsuficientesGarantiaExcepcion,
    MontoMonetarioInvalidoExcepcion,
    RepositorioBilleterasPuerto,
    RetencionGarantia,
    RetencionNoEncontradaExcepcion,
)
from app.aplicacion.servicio_billetera import ServicioAplicacionBilletera
from app.infraestructura.consumidor_eventos_rabbitmq import ConsumidorEventosBilleteraRabbitMQ
from app.infraestructura.repositorio_billeteras_memoria import RepositorioBilleterasMemoria
from app.infraestructura.repositorio_billeteras_postgres import RepositorioBilleterasPostgres


class SolicitudDeposito(BaseModel):
    monto: float = Field(..., gt=0)
    referencia: str = "recarga-manual"


class SolicitudRetencionGarantia(BaseModel):
    usuarioId: str
    subastaId: str
    montoPuja: float = Field(..., gt=0)
    referenciaTransaccion: str


class SolicitudCompensacionGarantia(BaseModel):
    motivo: str = "Compensacion Saga solicitada por subastas"


def serializar_retencion(r: RetencionGarantia) -> dict:
    return {
        "retencionId": r.retencion_id,
        "usuarioId": r.usuario_id,
        "subastaId": r.subasta_id,
        "montoPuja": float(r.monto_puja.valor),
        "montoRetenido": float(r.monto_retenido.valor),
        "referenciaTransaccion": r.referencia_transaccion,
        "estado": r.estado,
        "motivo": r.motivo,
        "fechaActualizacion": r.fecha_actualizacion,
    }


def construir_dependencias() -> tuple[
    RepositorioBilleterasPuerto,
    Optional[RepositorioBilleterasPostgres],
    Optional[ConsumidorEventosBilleteraRabbitMQ],
    ServicioAplicacionBilletera,
]:
    url_bd = os.getenv("BD_BILLETERA_URL", "").strip()
    repo_pg: Optional[RepositorioBilleterasPostgres] = None
    if url_bd:
        repo_pg = RepositorioBilleterasPostgres(url_bd)
        repo_pg.inicializar()
        repositorio: RepositorioBilleterasPuerto = repo_pg
    else:
        repositorio = RepositorioBilleterasMemoria()

    servicio = ServicioAplicacionBilletera(repositorio)

    url_rabbit = os.getenv("RABBITMQ_URL", "").strip()
    consumidor: Optional[ConsumidorEventosBilleteraRabbitMQ] = None
    if url_rabbit:
        consumidor = ConsumidorEventosBilleteraRabbitMQ(url_rabbit, servicio)
        consumidor.iniciar_en_segundo_plano()

    return repositorio, repo_pg, consumidor, servicio


estado_app: dict = {}


@asynccontextmanager
async def ciclo_vida(_app: FastAPI):
    _repo, repo_pg, consumidor, servicio = construir_dependencias()
    estado_app["servicio"] = servicio
    try:
        yield
    finally:
        if consumidor is not None:
            consumidor.detener()
        if repo_pg is not None:
            repo_pg.cerrar()


aplicacion = FastAPI(
    title="Servicio de Billetera y Garantias Escrow (MS-3)",
    description="Microservicio Hexagonal en Python/FastAPI con PostgreSQL ACID, Patron Saga y OpenAPI.",
    version="1.0.0",
    lifespan=ciclo_vida,
)

aplicacion.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def obtener_servicio() -> ServicioAplicacionBilletera:
    if "servicio" not in estado_app:
        estado_app["servicio"] = ServicioAplicacionBilletera(RepositorioBilleterasMemoria())
    return estado_app["servicio"]


def validar_propietario(usuario_id: str, solicitud: Request) -> None:
    usuario_autenticado = solicitud.headers.get("x-usuario-id")
    if not usuario_autenticado:
        raise HTTPException(status_code=401, detail="Se requiere una identidad autenticada.")
    if usuario_autenticado != usuario_id:
        raise HTTPException(status_code=403, detail="Solo puedes operar sobre tu propia billetera.")


@aplicacion.get("/salud", tags=["Salud"])
def verificar_salud():
    return {
        "servicio": "servicio-billetera",
        "tecnologia": "Python + FastAPI (OpenAPI + PostgreSQL)",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/billeteras/{usuario_id}", tags=["Billeteras"])
def consultar_billetera(usuario_id: str, solicitud: Request):
    validar_propietario(usuario_id, solicitud)
    try:
        b = obtener_servicio().consultar_billetera(usuario_id)
        return {
            "usuarioId": b.usuario_id,
            "saldoTotal": float(b.saldo_total),
            "saldoRetenido": float(b.saldo_retenido),
            "saldoDisponible": float(b.saldo_disponible),
        }
    except MontoMonetarioInvalidoExcepcion as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@aplicacion.post("/api/v1/billeteras/{usuario_id}/depositos", status_code=201, tags=["Billeteras"])
def realizar_deposito(usuario_id: str, cuerpo: SolicitudDeposito, solicitud: Request):
    validar_propietario(usuario_id, solicitud)
    try:
        b = obtener_servicio().depositar(usuario_id, cuerpo.monto, cuerpo.referencia)
        return {
            "usuarioId": b.usuario_id,
            "saldoTotal": float(b.saldo_total),
            "saldoRetenido": float(b.saldo_retenido),
            "saldoDisponible": float(b.saldo_disponible),
        }
    except MontoMonetarioInvalidoExcepcion as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@aplicacion.get("/api/v1/garantias/usuario/{usuario_id}", tags=["Garantias Saga"])
def listar_garantias_usuario(usuario_id: str, solicitud: Request):
    validar_propietario(usuario_id, solicitud)
    retenciones = obtener_servicio().listar_retenciones_usuario(usuario_id)
    return [serializar_retencion(r) for r in retenciones]


@aplicacion.post("/api/v1/garantias/retenciones", status_code=201, tags=["Garantias Saga"])
def crear_retencion_garantia(cuerpo: SolicitudRetencionGarantia):
    try:
        r = obtener_servicio().retener_garantia_puja(
            usuario_id=cuerpo.usuarioId,
            subasta_id=cuerpo.subastaId,
            monto_puja=cuerpo.montoPuja,
            referencia=cuerpo.referenciaTransaccion,
        )
        return serializar_retencion(r)
    except MontoMonetarioInvalidoExcepcion as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except FondosInsuficientesGarantiaExcepcion as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@aplicacion.post("/api/v1/garantias/retenciones/{retencion_id}/compensacion", tags=["Garantias Saga"])
def compensar_retencion_garantia(retencion_id: str, cuerpo: SolicitudCompensacionGarantia):
    try:
        r = obtener_servicio().compensar_retencion_saga(retencion_id, cuerpo.motivo)
        return serializar_retencion(r)
    except RetencionNoEncontradaExcepcion as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except EstadoRetencionInvalidoExcepcion as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
