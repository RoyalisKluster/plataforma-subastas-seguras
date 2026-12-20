"""
ADAPTADOR SECUNDARIO EN MEMORIA PARA NOTARIA CRIPTOGRAFICA
"""
import threading
from typing import Dict, List, Optional

from app.dominio.notaria import CadenaNotarialSubasta, RepositorioNotariaPuerto


class RepositorioNotariaMemoria(RepositorioNotariaPuerto):
    def __init__(self, con_semilla: bool = True) -> None:
        self._candado = threading.RLock()
        self._cadenas: Dict[str, CadenaNotarialSubasta] = {}
        if con_semilla:
            cadena_demo = CadenaNotarialSubasta(subasta_id="sub-demo-01", bien_id="bien-demo-01")
            cadena_demo.agregar_eslabon("APERTURA_SUBASTA", None, 450.00, "2026-12-15T22:00:00Z")
            cadena_demo.agregar_eslabon(
                "PUJA_REGISTRADA", "usr-comprador-01", 475.00, "2026-12-15T22:10:00Z"
            )
            self._cadenas["sub-demo-01"] = cadena_demo

    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        with self._candado:
            return self._cadenas.get(subasta_id)

    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        with self._candado:
            return list(self._cadenas.values())

    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        with self._candado:
            self._cadenas[cadena.subasta_id] = cadena
