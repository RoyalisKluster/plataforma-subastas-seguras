"""
ADAPTADOR SECUNDARIO EN MEMORIA (PRUEBAS UNITARIAS Y DESARROLLO LOCAL)
"""
import threading
from typing import Dict, List, Optional

from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    CadenaNotarialSubasta,
    RepositorioAuditoriaPuerto,
)


class RepositorioAuditoriaMemoria(RepositorioAuditoriaPuerto):
    def __init__(self, con_semilla: bool = True) -> None:
        self._candado = threading.RLock()
        self._cadenas: Dict[str, CadenaNotarialSubasta] = {}
        self._alertas: List[AlertaFraudeDominio] = []
        self._afinidad: Dict[str, Dict[str, int]] = {}
        if con_semilla:
            cadena_demo = CadenaNotarialSubasta(subasta_id="sub-demo-01", bien_id="bien-demo-01")
            cadena_demo.agregar_eslabon("APERTURA_SUBASTA", None, 450.00, "2026-12-15T22:00:00Z")
            cadena_demo.agregar_eslabon("PUJA_REGISTRADA", "usr-comprador-01", 475.00, "2026-12-15T22:10:00Z")
            self._cadenas["sub-demo-01"] = cadena_demo
            self._alertas.append(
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

    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        with self._candado:
            return self._cadenas.get(subasta_id)

    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        with self._candado:
            return list(self._cadenas.values())

    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        with self._candado:
            self._cadenas[cadena.subasta_id] = cadena

    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        with self._candado:
            return list(reversed(self._alertas))

    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        with self._candado:
            self._alertas.append(alerta)

    def registrar_interaccion_postor_vendedor(self, postor_id: str, vendedor_id: str) -> tuple[int, int]:
        with self._candado:
            por_vendedor = self._afinidad.setdefault(postor_id, {})
            por_vendedor[vendedor_id] = por_vendedor.get(vendedor_id, 0) + 1
            total = sum(por_vendedor.values())
            return por_vendedor[vendedor_id], total
