"""
PUNTO DE ARRANQUE DEL SERVICIO ANTIFRAUDE Y NOTARIA CRIPTOGRAFICA (MS-5)
Expone tanto API RESTful OpenAPI como GraphQL (/graphql), respaldado por MongoDB y RabbitMQ.
"""
from contextlib import asynccontextmanager
import os
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient
from strawberry.fastapi import GraphQLRouter

from app.aplicacion.servicio_auditoria import (
    PublicadorAlertasNulo,
    ServicioAplicacionAuditoria,
)
from app.dominio.notaria_antifraude import (
    PublicadorAlertasFraudePuerto,
    RepositorioAuditoriaPuerto,
)
from app.infraestructura.esquema_graphql import crear_esquema_graphql
from app.infraestructura.mensajeria_auditoria_rabbitmq import (
    ConsumidorAuditoriaRabbitMQ,
    PublicadorAlertasRabbitMQ,
)
from app.infraestructura.repositorio_auditoria_memoria import RepositorioAuditoriaMemoria
from app.infraestructura.repositorio_auditoria_mongo import RepositorioAuditoriaMongo

estado_app: dict = {}


def obtener_servicio() -> ServicioAplicacionAuditoria:
    if "servicio" not in estado_app:
        estado_app["servicio"] = ServicioAplicacionAuditoria(RepositorioAuditoriaMemoria())
    return estado_app["servicio"]


@asynccontextmanager
async def ciclo_vida(_app: FastAPI):
    url_mongo = os.getenv("BD_AUDITORIA_URL", "").strip()
    repo_mongo: Optional[RepositorioAuditoriaMongo] = None
    if url_mongo:
        repo_mongo = RepositorioAuditoriaMongo(url_mongo)
        repo_mongo.inicializar()
        repositorio: RepositorioAuditoriaPuerto = repo_mongo
    else:
        repositorio = RepositorioAuditoriaMemoria()

    url_rabbit = os.getenv("RABBITMQ_URL", "").strip()
    publicador: PublicadorAlertasFraudePuerto = (
        PublicadorAlertasRabbitMQ(url_rabbit) if url_rabbit else PublicadorAlertasNulo()
    )

    servicio = ServicioAplicacionAuditoria(repositorio=repositorio, publicador_alertas=publicador)
    estado_app["servicio"] = servicio

    consumidor: Optional[ConsumidorAuditoriaRabbitMQ] = None
    if url_rabbit:
        consumidor = ConsumidorAuditoriaRabbitMQ(url_rabbit, servicio)
        consumidor.iniciar_en_segundo_plano()

    try:
        yield
    finally:
        if consumidor is not None:
            consumidor.detener()
        if repo_mongo is not None:
            repo_mongo.cerrar()


aplicacion = FastAPI(
    title="Servicio Antifraude y Notaria Criptografica (MS-5)",
    description="Deteccion de Shill Bidding y cadena SHA-256 con MongoDB, RabbitMQ, REST OpenAPI y GraphQL.",
    version="1.0.0",
    lifespan=ciclo_vida,
)

aplicacion.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

esquema_gql = crear_esquema_graphql(obtener_servicio)
enrutador_graphql = GraphQLRouter(esquema_gql)
aplicacion.include_router(enrutador_graphql, prefix="/graphql", tags=["GraphQL"])


@aplicacion.on_event("startup")
def conectar_mongodb() -> None:
    cliente_mongo.admin.command("ping")


@aplicacion.on_event("shutdown")
def cerrar_mongodb() -> None:
    cliente_mongo.close()


@aplicacion.get("/salud", tags=["Salud"])
def verificar_salud():
    return {
        "servicio": "servicio-antifraude-notaria",
        "tecnologia": "Python + FastAPI + Strawberry GraphQL + MongoDB",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/auditoria/alertas", tags=["Antifraude REST"])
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
        for a in obtener_servicio().listar_alertas(subasta_id=subastaId, puntaje_minimo=puntajeMinimo)
    ]


@aplicacion.get("/api/v1/auditoria/certificados", tags=["Notaria SHA-256 REST"])
def listar_certificados_subastas():
    return [
        {
            "certificadoId": f"cert-{c.subasta_id}",
            "subastaId": c.subasta_id,
            "bienId": c.bien_id,
            "cerrada": c.cerrada,
            "ganadorId": c.ganador_id,
            "montoFinal": c.monto_final if c.cerrada else c.eslabones[-1].monto,
            "cadenaValida": c.verificar_integridad(),
            "totalEslabones": len(c.eslabones),
            "hashRaiz": c.eslabones[0].hash_actual,
            "hashCierreFinal": c.eslabones[-1].hash_actual,
        }
        for c in obtener_servicio().listar_cadenas()
        if c.eslabones
    ]


@aplicacion.get("/api/v1/auditoria/certificados/{subasta_id}", tags=["Notaria SHA-256 REST"])
def obtener_certificado_subasta(subasta_id: str):
    cadena = obtener_servicio().consultar_cadena(subasta_id)
    if not cadena or not cadena.eslabones:
        raise HTTPException(
            status_code=404, detail="No existe registro notarial para la subasta indicada."
        )
    return {
        "certificadoId": f"cert-{cadena.subasta_id}",
        "subastaId": cadena.subasta_id,
        "bienId": cadena.bien_id,
        "cerrada": cadena.cerrada,
        "ganadorId": cadena.ganador_id,
        "montoFinal": cadena.monto_final if cadena.cerrada else cadena.eslabones[-1].monto,
        "cadenaValida": cadena.verificar_integridad(),
        "totalEslabones": len(cadena.eslabones),
        "hashRaiz": cadena.eslabones[0].hash_actual,
        "hashCierreFinal": cadena.eslabones[-1].hash_actual,
    }
