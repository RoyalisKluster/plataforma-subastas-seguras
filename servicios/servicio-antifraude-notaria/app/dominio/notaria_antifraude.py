"""
CAPA DE DOMINIO PURO: ANTIFRAUDE (SHILL BIDDING) Y NOTARIA CRIPTOGRAFICA SHA-256
Opciones B y C del valor agregado del sistema.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import hashlib
from typing import List, Optional


@dataclass(frozen=True)
class PuntajeRiesgo:
    """Objeto de Valor: puntaje normalizado entre 0 y 100."""
    puntos: int

    def SuperaUmbralCongelamiento(self, umbral: int = 70) -> bool:
        return self.puntos >= umbral


class EspecificacionDeteccionColusion:
    """Especificacion de Dominio para evaluar sospecha de Shill Bidding."""

    def evaluar(
        self,
        huella_postor: str,
        huella_vendedor: str,
        proporcion_pujas_mismo_vendedor: float,
        segundos_desde_puja_anterior: int,
    ) -> tuple[PuntajeRiesgo, List[str]]:
        puntos = 0
        reglas: List[str] = []

        if huella_postor and huella_vendedor and huella_postor == huella_vendedor:
            puntos += 60
            reglas.append("COINCIDENCIA_HUELLA_DISPOSITIVO_VENDEDOR")

        if proporcion_pujas_mismo_vendedor >= 0.80:
            puntos += 35
            reglas.append("AFINIDAD_EXCLUSIVA_MISMO_VENDEDOR")

        if 0 <= segundos_desde_puja_anterior <= 3:
            puntos += 25
            reglas.append("RAFAGA_ARTIFICIAL_DE_PUJAS")

        return PuntajeRiesgo(min(puntos, 100)), reglas


@dataclass
class AlertaFraudeDominio:
    alerta_id: str
    subasta_id: str
    postor_sospechoso_id: str
    vendedor_id: str
    puntaje_riesgo: int
    reglas_activadas: List[str]
    subasta_congelada: bool
    fecha_deteccion: str


@dataclass(frozen=True)
class EslabonNotarialDominio:
    """Objeto de Valor / Entidad inmutable de la cadena criptografica."""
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
        contenido = f"{indice}|{subasta_id}|{tipo_operacion}|{postor_id or ''}|{monto:.2f}|{marca_tiempo}|{hash_anterior}"
        return hashlib.sha256(contenido.encode("utf-8")).hexdigest()


@dataclass
class CadenaNotarialSubasta:
    """Raiz de Agregado: garantiza integridad y no-repudio del historial de una subasta."""
    subasta_id: str
    bien_id: str
    eslabones: List[EslabonNotarialDominio] = field(default_factory=list)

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
            monto=monto,
            marca_tiempo=marca_tiempo,
            hash_anterior=hash_anterior,
            hash_actual=hash_actual,
        )
        self.eslabones.append(nuevo)
        return nuevo

    def verificar_integridad(self) -> bool:
        hash_esperado_anterior = "0" * 64
        for eslabon in self.eslabones:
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


class RepositorioAuditoriaPuerto(ABC):
    @abstractmethod
    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        pass

    @abstractmethod
    def guardar_cadena(self, cadena: CadenaNotarialSubasta) -> None:
        pass

    @abstractmethod
    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        pass

    @abstractmethod
    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        pass
