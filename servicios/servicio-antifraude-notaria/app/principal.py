"""
PUNTO DE ARRANQUE DEL SERVICIO ANTIFRAUDE Y NOTARIA CRIPTOGRAFICA (MS-5)
Expone tanto API RESTful OpenAPI como GraphQL (/graphql).
"""
from typing import Dict, List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from strawberry.fastapi import GraphQLRouter

from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    CadenaNotarialSubasta,
    RepositorioAuditoriaPuerto,
)
from app.aplicacion.servicio_auditoria import ServicioAplicacionAuditoria
from app.infraestructura.esquema_graphql import crear_esquema_graphql


class RepositorioAuditoriaMemoriaBase(RepositorioAuditoriaPuerto):
    """
    Adaptador secundario inicial con datos semilla verificables para el Proyecto Base.
    TODO [Integrante 2]: Implementar `RepositorioAuditoriaMongo` con `pymongo` contra `BD_AUDITORIA_URL`
    y el trabajador RabbitMQ para ingesta de pujas y emision de alertas de congelamiento.
    """

    def __init__(self) -> None:
        cadena_demo = CadenaNotarialSubasta(subasta_id="sub-demo-01", bien_id="bien-demo-01")
        cadena_demo.agregar_eslabon("APERTURA_SUBASTA", None, 450.00, "2026-12-15T22:00:00Z")
        cadena_demo.agregar_eslabon("PUJA_REGISTRADA", "usr-comprador-01", 475.00, "2026-12-15T22:10:00Z")
        self._cadenas: Dict[str, CadenaNotarialSubasta] = {"sub-demo-01": cadena_demo}
        self._alertas: List[AlertaFraudeDominio] = [
            AlertaFraudeDominio(
                alerta_id="alr-demo-01",
                subasta_id="sub-demo-01",
                postor_sospechoso_id="usr-complice-99",
                vendedor_id="usr-vendedor-01",
                puntaje_riesgo=85,
                reglas_activadas=[
                    "COINCIDENCIA_HUELLA_DISPOSITIVO_VENDEDOR",
                    "RAFAGA_ARTIFICIAL_DE_PUJAS",
                ],
                subasta_congelada=False,
                fecha_deteccion="2026-12-15T22:15:00Z",
            )
        ]

    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        return self._cadenas.get(subasta_id)

    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        self._cadenas[cadena.subasta_id] = cadena

    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        return list(self._alertas)

    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        self._alertas.append(alerta)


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

repositorio_base = RepositorioAuditoriaMemoriaBase()
servicio_auditoria = ServicioAplicacionAuditoria(repositorio_base)

esquema_gql = crear_esquema_graphql(servicio_auditoria)
enrutador_graphql = GraphQLRouter(esquema_gql)
aplicacion.include_router(enrutador_graphql, prefix="/graphql", tags=["GraphQL"])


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
