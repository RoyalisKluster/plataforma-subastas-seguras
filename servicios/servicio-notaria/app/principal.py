"""
PUNTO DE ARRANQUE: SERVICIO DE NOTARIA CRIPTOGRAFICA (MS-6)
Responsabilidad unica: cadena inmutable SHA-256 y certificados verificables via REST y GraphQL.
"""
from contextlib import asynccontextmanager
import os
from typing import Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from strawberry.fastapi import GraphQLRouter

from app.aplicacion.servicio_notaria import ServicioAplicacionNotaria
from app.dominio.notaria import RepositorioNotariaPuerto
from app.infraestructura.esquema_graphql import crear_esquema_graphql
from app.infraestructura.mensajeria_notaria_rabbitmq import ConsumidorNotariaRabbitMQ
from app.infraestructura.repositorio_notaria_memoria import RepositorioNotariaMemoria
from app.infraestructura.repositorio_notaria_mongo import RepositorioNotariaMongo

estado_app: dict = {}


def obtener_servicio() -> ServicioAplicacionNotaria:
    if "servicio" not in estado_app:
        estado_app["servicio"] = ServicioAplicacionNotaria(RepositorioNotariaMemoria())
    return estado_app["servicio"]


@asynccontextmanager
async def ciclo_vida(_app: FastAPI):
    url_mongo = os.getenv("BD_NOTARIA_URL", "").strip()
    repo_mongo: Optional[RepositorioNotariaMongo] = None
    if url_mongo:
        repo_mongo = RepositorioNotariaMongo(url_mongo)
        repo_mongo.inicializar()
        repositorio: RepositorioNotariaPuerto = repo_mongo
    else:
        repositorio = RepositorioNotariaMemoria()

    servicio = ServicioAplicacionNotaria(repositorio=repositorio)
    estado_app["servicio"] = servicio

    url_rabbit = os.getenv("RABBITMQ_URL", "").strip()
    consumidor: Optional[ConsumidorNotariaRabbitMQ] = None
    if url_rabbit:
        consumidor = ConsumidorNotariaRabbitMQ(url_rabbit, servicio)
        consumidor.iniciar_en_segundo_plano()

    try:
        yield
    finally:
        if consumidor is not None:
            consumidor.detener()
        if repo_mongo is not None:
            repo_mongo.cerrar()


aplicacion = FastAPI(
    title="Servicio de Notaria Criptografica (MS-6)",
    description="Cadena inmutable SHA-256 y certificados de adjudicacion via REST OpenAPI y GraphQL.",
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


@aplicacion.get("/salud", tags=["Salud"])
def verificar_salud():
    return {
        "servicio": "servicio-notaria",
        "tecnologia": "Python + FastAPI + Strawberry GraphQL + MongoDB",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/notaria/certificados", tags=["Notaria SHA-256"])
@aplicacion.get("/api/v1/auditoria/certificados", tags=["Compatibilidad"])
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


@aplicacion.get("/api/v1/notaria/certificados/{subasta_id}", tags=["Notaria SHA-256"])
@aplicacion.get("/api/v1/auditoria/certificados/{subasta_id}", tags=["Compatibilidad"])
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
