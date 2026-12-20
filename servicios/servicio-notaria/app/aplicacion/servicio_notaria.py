"""
CAPA DE APLICACION: CASOS DE USO EXCLUSIVOS DE NOTARIA CRIPTOGRAFICA
"""
from datetime import datetime, timezone
from typing import List, Optional

from app.dominio.notaria import CadenaNotarialSubasta, RepositorioNotariaPuerto


class ServicioAplicacionNotaria:
    def __init__(self, repositorio: RepositorioNotariaPuerto):
        self.repositorio = repositorio

    def consultar_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        return self.repositorio.obtener_cadena(subasta_id)

    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        return self.repositorio.listar_cadenas()

    def registrar_puja_en_cadena(
        self,
        subasta_id: str,
        bien_id: str,
        postor_id: str,
        monto: float,
        marca_tiempo: str = "",
    ) -> CadenaNotarialSubasta:
        instante = marca_tiempo or datetime.now(timezone.utc).isoformat()
        cadena = self.repositorio.obtener_cadena(subasta_id)
        if cadena is None:
            cadena = CadenaNotarialSubasta(
                subasta_id=subasta_id, bien_id=bien_id or "bien-registrado"
            )
            cadena.agregar_eslabon("APERTURA_SUBASTA", None, 0.0, instante)
        cadena.agregar_eslabon("PUJA_REGISTRADA", postor_id, monto, instante)
        self.repositorio.guardar_cadena(cadena)
        return cadena

    def sellar_cierre_subasta(
        self,
        subasta_id: str,
        bien_id: str,
        ganador_id: Optional[str],
        monto_final: float,
        fecha_cierre: str = "",
    ) -> CadenaNotarialSubasta:
        instante = fecha_cierre or datetime.now(timezone.utc).isoformat()
        cadena = self.repositorio.obtener_cadena(subasta_id)
        if cadena is None:
            cadena = CadenaNotarialSubasta(
                subasta_id=subasta_id, bien_id=bien_id or "bien-adjudicado"
            )
            cadena.agregar_eslabon("APERTURA_SUBASTA", None, 0.0, instante)
        cadena.sellar_adjudicacion(ganador_id=ganador_id, monto_final=monto_final, marca_tiempo=instante)
        self.repositorio.guardar_cadena(cadena)
        return cadena
