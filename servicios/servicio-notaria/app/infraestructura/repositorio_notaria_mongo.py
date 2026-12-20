"""
ADAPTADOR SECUNDARIO MONGODB EXCLUSIVO PARA CADENAS NOTARIALES SHA-256
"""
import os
from typing import List, Optional
from pymongo import DESCENDING, MongoClient

from app.dominio.notaria import (
    CadenaNotarialSubasta,
    EslabonNotarialDominio,
    RepositorioNotariaPuerto,
)


class RepositorioNotariaMongo(RepositorioNotariaPuerto):
    def __init__(self, url_mongo: Optional[str] = None, nombre_bd: Optional[str] = None) -> None:
        self._url = url_mongo or os.getenv("BD_NOTARIA_URL", "")
        self._nombre_bd = nombre_bd or os.getenv("BD_NOTARIA_NOMBRE", "bd_notaria")
        if not self._url:
            raise RuntimeError("La variable BD_NOTARIA_URL es obligatoria para MongoDB.")
        self._cliente: Optional[MongoClient] = None

    def inicializar(self) -> None:
        self._cliente = MongoClient(self._url, serverSelectionTimeoutMS=5000)
        bd = self._cliente[self._nombre_bd]
        bd["cadenas_notariales"].create_index("subasta_id", unique=True)

        if bd["cadenas_notariales"].count_documents({"subasta_id": "sub-demo-01"}, limit=1) == 0:
            cadena_demo = CadenaNotarialSubasta(subasta_id="sub-demo-01", bien_id="bien-demo-01")
            cadena_demo.agregar_eslabon("APERTURA_SUBASTA", None, 450.00, "2026-12-15T22:00:00Z")
            cadena_demo.agregar_eslabon(
                "PUJA_REGISTRADA", "usr-comprador-01", 475.00, "2026-12-15T22:10:00Z"
            )
            self.guardar_cadena(cadena_demo)

    def cerrar(self) -> None:
        if self._cliente is not None:
            self._cliente.close()
            self._cliente = None

    def _bd(self):
        if self._cliente is None:
            raise RuntimeError("El cliente MongoDB de notaria no esta inicializado.")
        return self._cliente[self._nombre_bd]

    @staticmethod
    def _hidratar_cadena(doc: dict) -> CadenaNotarialSubasta:
        eslabones = [
            EslabonNotarialDominio(
                indice=int(e["indice"]),
                subasta_id=str(e["subasta_id"]),
                tipo_operacion=str(e["tipo_operacion"]),
                postor_id=e.get("postor_id"),
                monto=float(e["monto"]),
                marca_tiempo=str(e["marca_tiempo"]),
                hash_anterior=str(e["hash_anterior"]),
                hash_actual=str(e["hash_actual"]),
            )
            for e in doc.get("eslabones", [])
        ]
        return CadenaNotarialSubasta(
            subasta_id=str(doc["subasta_id"]),
            bien_id=str(doc.get("bien_id", "")),
            eslabones=eslabones,
            cerrada=bool(doc.get("cerrada", False)),
            ganador_id=doc.get("ganador_id"),
            monto_final=float(doc.get("monto_final", 0.0)),
            fecha_emision=doc.get("fecha_emision"),
        )

    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        doc = self._bd()["cadenas_notariales"].find_one({"subasta_id": subasta_id})
        if doc is None:
            return None
        return self._hidratar_cadena(doc)

    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        cursor = self._bd()["cadenas_notariales"].find().sort("subasta_id", DESCENDING)
        return [self._hidratar_cadena(doc) for doc in cursor]

    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        documento = {
            "subasta_id": cadena.subasta_id,
            "bien_id": cadena.bien_id,
            "cerrada": cadena.cerrada,
            "ganador_id": cadena.ganador_id,
            "monto_final": cadena.monto_final,
            "fecha_emision": cadena.fecha_emision,
            "eslabones": [
                {
                    "indice": e.indice,
                    "subasta_id": e.subasta_id,
                    "tipo_operacion": e.tipo_operacion,
                    "postor_id": e.postor_id,
                    "monto": e.monto,
                    "marca_tiempo": e.marca_tiempo,
                    "hash_anterior": e.hash_anterior,
                    "hash_actual": e.hash_actual,
                }
                for e in cadena.eslabones
            ],
        }
        self._bd()["cadenas_notariales"].update_one(
            {"subasta_id": cadena.subasta_id},
            {"$set": documento},
            upsert=True,
        )
