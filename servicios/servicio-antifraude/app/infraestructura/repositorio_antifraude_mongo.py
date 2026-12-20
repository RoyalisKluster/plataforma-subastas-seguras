"""
ADAPTADOR SECUNDARIO MONGODB EXCLUSIVO PARA DETECCION ANTIFRAUDE
"""
import os
from typing import List, Optional
from pymongo import DESCENDING, MongoClient, ReturnDocument

from app.dominio.antifraude import (
    AlertaFraudeDominio,
    EstadoRecienteSubasta,
    RepositorioAntifraudePuerto,
)


class RepositorioAntifraudeMongo(RepositorioAntifraudePuerto):
    def __init__(self, url_mongo: Optional[str] = None, nombre_bd: Optional[str] = None) -> None:
        self._url = url_mongo or os.getenv("BD_ANTIFRAUDE_URL", "")
        self._nombre_bd = nombre_bd or os.getenv("BD_ANTIFRAUDE_NOMBRE", "bd_antifraude")
        if not self._url:
            raise RuntimeError("La variable BD_ANTIFRAUDE_URL es obligatoria para MongoDB.")
        self._cliente: Optional[MongoClient] = None

    def inicializar(self) -> None:
        self._cliente = MongoClient(self._url, serverSelectionTimeoutMS=5000)
        bd = self._cliente[self._nombre_bd]
        bd["alertas_fraude"].create_index("alerta_id", unique=True)
        bd["alertas_fraude"].create_index([("fecha_deteccion", DESCENDING)])
        bd["afinidad_postores"].create_index("postor_id", unique=True)
        bd["estado_subastas"].create_index("subasta_id", unique=True)

        if bd["alertas_fraude"].count_documents({"alerta_id": "alr-demo-01"}, limit=1) == 0:
            self.guardar_alerta(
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
            )

    def cerrar(self) -> None:
        if self._cliente is not None:
            self._cliente.close()
            self._cliente = None

    def _bd(self):
        if self._cliente is None:
            raise RuntimeError("El cliente MongoDB de antifraude no esta inicializado.")
        return self._cliente[self._nombre_bd]

    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        cursor = self._bd()["alertas_fraude"].find().sort("fecha_deteccion", DESCENDING)
        return [
            AlertaFraudeDominio(
                alerta_id=str(d["alerta_id"]),
                subasta_id=str(d["subasta_id"]),
                postor_sospechoso_id=str(d["postor_sospechoso_id"]),
                vendedor_id=str(d["vendedor_id"]),
                puntaje_riesgo=int(d["puntaje_riesgo"]),
                reglas_activadas=list(d.get("reglas_activadas", [])),
                subasta_congelada=bool(d.get("subasta_congelada", False)),
                fecha_deteccion=str(d["fecha_deteccion"]),
            )
            for d in cursor
        ]

    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        self._bd()["alertas_fraude"].update_one(
            {"alerta_id": alerta.alerta_id},
            {
                "$set": {
                    "alerta_id": alerta.alerta_id,
                    "subasta_id": alerta.subasta_id,
                    "postor_sospechoso_id": alerta.postor_sospechoso_id,
                    "vendedor_id": alerta.vendedor_id,
                    "puntaje_riesgo": alerta.puntaje_riesgo,
                    "reglas_activadas": alerta.reglas_activadas,
                    "subasta_congelada": alerta.subasta_congelada,
                    "fecha_deteccion": alerta.fecha_deteccion,
                }
            },
            upsert=True,
        )

    def obtener_estado_subasta(self, subasta_id: str) -> EstadoRecienteSubasta:
        doc = self._bd()["estado_subastas"].find_one({"subasta_id": subasta_id})
        if doc is None:
            return EstadoRecienteSubasta()
        return EstadoRecienteSubasta(
            ultimo_postor_id=doc.get("ultimo_postor_id"),
            ultima_marca_tiempo=doc.get("ultima_marca_tiempo"),
        )

    def actualizar_estado_subasta(
        self, subasta_id: str, postor_id: str, marca_tiempo: str
    ) -> None:
        self._bd()["estado_subastas"].update_one(
            {"subasta_id": subasta_id},
            {
                "$set": {
                    "subasta_id": subasta_id,
                    "ultimo_postor_id": postor_id,
                    "ultima_marca_tiempo": marca_tiempo,
                }
            },
            upsert=True,
        )

    def registrar_interaccion_postor_vendedor(
        self, postor_id: str, vendedor_id: str
    ) -> tuple[int, int]:
        clave_vendedor = vendedor_id.replace(".", "_") or "desconocido"
        doc = self._bd()["afinidad_postores"].find_one_and_update(
            {"postor_id": postor_id},
            {"$inc": {"total_pujas": 1, f"vendedores.{clave_vendedor}": 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        total = int(doc.get("total_pujas", 1))
        al_vendedor = int(doc.get("vendedores", {}).get(clave_vendedor, 1))
        return al_vendedor, total
