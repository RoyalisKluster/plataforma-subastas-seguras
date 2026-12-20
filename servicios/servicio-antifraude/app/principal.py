"""
PUNTO DE ARRANQUE: SERVICIO ANTIFRAUDE (MS-5)
Responsabilidad unica: deteccion de colusion (Shill Bidding) y alertas de congelamiento.
"""
from contextlib import asynccontextmanager
import os
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.aplicacion.servicio_antifraude import (
    PublicadorAlertasNulo,
    ServicioAplicacionAntifraude,
)
from app.dominio.antifraude import (
    PublicadorAlertasFraudePuerto,
    RepositorioAntifraudePuerto,
)
from app.infraestructura.mensajeria_antifraude_rabbitmq import (
    ConsumidorAntifraudeRabbitMQ,
    PublicadorAlertasRabbitMQ,
)
from app.infraestructura.repositorio_antifraude_memoria import RepositorioAntifraudeMemoria
from app.infraestructura.repositorio_antifraude_mongo import RepositorioAntifraudeMongo

estado_app: dict = {}


class SolicitudAlertaManual(BaseModel):
    subastaId: str
    postorSospechosoId: str
    motivo: str


def obtener_servicio() -> ServicioAplicacionAntifraude:
    if "servicio" not in estado_app:
        estado_app["servicio"] = ServicioAplicacionAntifraude(RepositorioAntifraudeMemoria())
    return estado_app["servicio"]


@asynccontextmanager
async def ciclo_vida(_app: FastAPI):
    url_mongo = os.getenv("BD_ANTIFRAUDE_URL", "").strip()
    repo_mongo: Optional[RepositorioAntifraudeMongo] = None
    if url_mongo:
        repo_mongo = RepositorioAntifraudeMongo(url_mongo)
        repo_mongo.inicializar()
        repositorio: RepositorioAntifraudePuerto = repo_mongo
    else:
        repositorio = RepositorioAntifraudeMemoria()

    url_rabbit = os.getenv("RABBITMQ_URL", "").strip()
    publicador: PublicadorAlertasFraudePuerto = (
        PublicadorAlertasRabbitMQ(url_rabbit) if url_rabbit else PublicadorAlertasNulo()
    )

    servicio = ServicioAplicacionAntifraude(repositorio=repositorio, publicador_alertas=publicador)
    estado_app["servicio"] = servicio

    consumidor: Optional[ConsumidorAntifraudeRabbitMQ] = None
    if url_rabbit:
        consumidor = ConsumidorAntifraudeRabbitMQ(url_rabbit, servicio)
        consumidor.iniciar_en_segundo_plano()

    try:
        yield
    finally:
        if consumidor is not None:
            consumidor.detener()
        if repo_mongo is not None:
            repo_mongo.cerrar()


aplicacion = FastAPI(
    title="Servicio Antifraude (MS-5)",
    description="Deteccion de Shill Bidding y emision de alertas de congelamiento en MongoDB y RabbitMQ.",
    version="1.0.0",
    lifespan=ciclo_vida,
)

aplicacion.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@aplicacion.get("/salud", tags=["Salud"])
def verificar_salud():
    return {
        "servicio": "servicio-antifraude",
        "tecnologia": "Python + FastAPI + MongoDB",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/antifraude/alertas", tags=["Antifraude"])
@aplicacion.get("/api/v1/auditoria/alertas", tags=["Compatibilidad"])
def obtener_alertas_fraude(subastaId: Optional[str] = None, puntajeMinimo: int = 0):
    return [
        {
            "alertaId": a.alerta_id,
            "subastaId": a.subasta_id,
            "postorSospechosoId": a.postor_sospechoso_id,
            "vendedorId": a.vendedor_id,
            "puntajeRiesgo": a.puntaje_riesgo,
            "reglasActivadas": a.reglas_activadas,
            "subastaCongelada": a.subasta_congelada,
            "fechaDeteccion": a.fecha_deteccion,
        }
        for a in obtener_servicio().listar_alertas(
            subasta_id=subastaId, puntaje_minimo=puntajeMinimo
        )
    ]


@aplicacion.post("/api/v1/antifraude/alertas", status_code=201, tags=["Antifraude"])
def crear_alerta_manual(cuerpo: SolicitudAlertaManual):
    try:
        a = obtener_servicio().registrar_alerta_manual(
            subasta_id=cuerpo.subastaId,
            postor_id=cuerpo.postorSospechosoId,
            motivo=cuerpo.motivo,
        )
        return {
            "alertaId": a.alerta_id,
            "subastaId": a.subasta_id,
            "postorSospechosoId": a.postor_sospechoso_id,
            "vendedorId": a.vendedor_id,
            "puntajeRiesgo": a.puntaje_riesgo,
            "reglasActivadas": a.reglas_activadas,
            "subastaCongelada": a.subasta_congelada,
            "fechaDeteccion": a.fecha_deteccion,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
