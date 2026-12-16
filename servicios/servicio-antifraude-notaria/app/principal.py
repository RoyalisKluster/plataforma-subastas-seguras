"""
PUNTO DE ARRANQUE DEL SERVICIO ANTIFRAUDE Y NOTARIA CRIPTOGRAFICA (MS-5)
Expone tanto API RESTful OpenAPI como GraphQL (/graphql).
"""
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient
from strawberry.fastapi import GraphQLRouter

from app.aplicacion.servicio_auditoria import ServicioAplicacionAuditoria
from app.infraestructura.repositorio_auditoria_mongo import RepositorioAuditoriaMongo
from app.infraestructura.esquema_graphql import crear_esquema_graphql


url_mongo = os.getenv("BD_AUDITORIA_URL")
nombre_bd = os.getenv("BD_AUDITORIA_NOMBRE")
if not url_mongo or not nombre_bd:
    raise RuntimeError("BD_AUDITORIA_URL y BD_AUDITORIA_NOMBRE son obligatorias.")

cliente_mongo = MongoClient(url_mongo, serverSelectionTimeoutMS=10000)
repositorio_base = RepositorioAuditoriaMongo(cliente_mongo, nombre_bd)
servicio_auditoria = ServicioAplicacionAuditoria(repositorio_base)


aplicacion = FastAPI(
    title="Servicio Antifraude y Notaria Criptografica (MS-5)",
    description="Deteccion de Shill Bidding y cadena SHA-256 con REST OpenAPI y GraphQL.",
    version="1.0.0",
)

aplicacion.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

esquema_gql = crear_esquema_graphql(servicio_auditoria)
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
        "tecnologia": "Python + FastAPI + Strawberry GraphQL",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/auditoria/alertas", tags=["Antifraude REST"])
def obtener_alertas_fraude():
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
        for a in servicio_auditoria.listar_alertas()
    ]


@aplicacion.get("/api/v1/auditoria/certificados/{subasta_id}", tags=["Notaria SHA-256 REST"])
def obtener_certificado_subasta(subasta_id: str):
    cadena = servicio_auditoria.consultar_cadena(subasta_id)
    if not cadena or not cadena.eslabones:
        raise HTTPException(status_code=404, detail="No existe registro notarial para la subasta indicada.")
    return {
        "subastaId": cadena.subasta_id,
        "bienId": cadena.bien_id,
        "cadenaValida": cadena.verificar_integridad(),
        "totalEslabones": len(cadena.eslabones),
        "hashRaiz": cadena.eslabones[0].hash_actual,
        "hashCierreFinal": cadena.eslabones[-1].hash_actual,
    }
