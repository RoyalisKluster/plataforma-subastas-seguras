"""
CAPA DE DOMINIO PURO: NOTARIA CRIPTOGRAFICA SHA-256
Responsabilidad unica: mantener la cadena inmutable de hashes y sellar certificados de adjudicacion.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import hashlib
from typing import List, Optional


@dataclass(frozen=True)
class EslabonNotarialDominio:
    """Objeto de Valor inmutable de la cadena criptografica SHA-256."""
    indice: int
    subasta_id: str
    tipo_operacion: str
    postor_id: Optional[str]
    monto: float
    marca_tiempo: str
    hash_anterior: str
    hash_actual: str

    @staticmethod
    def calcular_hash(
        indice: int,
        subasta_id: str,
        tipo_operacion: str,
        postor_id: Optional[str],
        monto: float,
        marca_tiempo: str,
        hash_anterior: str,
    ) -> str:
        contenido = (
            f"{indice}|{subasta_id}|{tipo_operacion}|{postor_id or ''}|"
            f"{monto:.2f}|{marca_tiempo}|{hash_anterior}"
        )
        return hashlib.sha256(contenido.encode("utf-8")).hexdigest()


@dataclass
class CadenaNotarialSubasta:
    """Raiz de Agregado: garantiza integridad y no-repudio del historial de una subasta."""
    subasta_id: str
    bien_id: str
    eslabones: List[EslabonNotarialDominio] = field(default_factory=list)
    cerrada: bool = False
    ganador_id: Optional[str] = None
    monto_final: float = 0.0
    fecha_emision: Optional[str] = None

    def agregar_eslabon(
        self, tipo_operacion: str, postor_id: Optional[str], monto: float, marca_tiempo: str
    ) -> EslabonNotarialDominio:
        indice = len(self.eslabones)
        hash_anterior = self.eslabones[-1].hash_actual if self.eslabones else "0" * 64
        hash_actual = EslabonNotarialDominio.calcular_hash(
            indice, self.subasta_id, tipo_operacion, postor_id, monto, marca_tiempo, hash_anterior
        )
        nuevo = EslabonNotarialDominio(
            indice=indice,
            subasta_id=self.subasta_id,
            tipo_operacion=tipo_operacion,
            postor_id=postor_id,
            monto=round(float(monto), 2),
            marca_tiempo=marca_tiempo,
            hash_anterior=hash_anterior,
            hash_actual=hash_actual,
        )
        self.eslabones.append(nuevo)
        return nuevo

    def sellar_adjudicacion(
        self, ganador_id: Optional[str], monto_final: float, marca_tiempo: str
    ) -> Optional[EslabonNotarialDominio]:
        if self.cerrada:
            return self.eslabones[-1] if self.eslabones else None
        eslabon = self.agregar_eslabon("CIERRE_ADJUDICACION", ganador_id, monto_final, marca_tiempo)
        self.cerrada = True
        self.ganador_id = ganador_id
        self.monto_final = round(float(monto_final), 2)
        self.fecha_emision = marca_tiempo
        return eslabon

    def verificar_integridad(self) -> bool:
        hash_esperado_anterior = "0" * 64
        for indice_esperado, eslabon in enumerate(self.eslabones):
            if eslabon.indice != indice_esperado:
                return False
            if eslabon.hash_anterior != hash_esperado_anterior:
                return False
            recalculado = EslabonNotarialDominio.calcular_hash(
                eslabon.indice,
                eslabon.subasta_id,
                eslabon.tipo_operacion,
                eslabon.postor_id,
                eslabon.monto,
                eslabon.marca_tiempo,
                eslabon.hash_anterior,
            )
            if recalculado != eslabon.hash_actual:
                return False
            hash_esperado_anterior = eslabon.hash_actual
        return True


class RepositorioNotariaPuerto(ABC):
    @abstractmethod
    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        pass

    @abstractmethod
    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        pass

    @abstractmethod
    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        pass
