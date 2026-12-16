from dataclasses import asdict
from typing import List, Optional

from pymongo import MongoClient

from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    CadenaNotarialSubasta,
    EslabonNotarialDominio,
    RepositorioAuditoriaPuerto,
)


class RepositorioAuditoriaMongo(RepositorioAuditoriaPuerto):
    def __init__(self, cliente: MongoClient, nombre_bd: str) -> None:
        base_datos = cliente[nombre_bd]
        self._cadenas = base_datos["cadenas_notariales"]
        self._alertas = base_datos["alertas_fraude"]

    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        documento = self._cadenas.find_one({"_id": subasta_id})
        if documento is None:
            return None
        return CadenaNotarialSubasta(
            subasta_id=documento["subasta_id"],
            bien_id=documento["bien_id"],
            eslabones=[EslabonNotarialDominio(**eslabon) for eslabon in documento["eslabones"]],
        )

    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        documento = asdict(cadena)
        documento["_id"] = cadena.subasta_id
        self._cadenas.replace_one({"_id": cadena.subasta_id}, documento, upsert=True)

    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        return [
            AlertaFraudeDominio(
                alerta_id=documento["alerta_id"],
                subasta_id=documento["subasta_id"],
                postor_sospechoso_id=documento["postor_sospechoso_id"],
                vendedor_id=documento["vendedor_id"],
                puntaje_riesgo=documento["puntaje_riesgo"],
                reglas_activadas=documento["reglas_activadas"],
                subasta_congelada=documento["subasta_congelada"],
                fecha_deteccion=documento["fecha_deteccion"],
            )
            for documento in self._alertas.find().sort("_id", 1)
        ]

    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        documento = asdict(alerta)
        documento["_id"] = alerta.alerta_id
        self._alertas.replace_one({"_id": alerta.alerta_id}, documento, upsert=True)