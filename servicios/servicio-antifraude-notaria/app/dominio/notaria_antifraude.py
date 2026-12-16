"""
CAPA DE DOMINIO PURO: ANTIFRAUDE (SHILL BIDDING) Y NOTARIA CRIPTOGRAFICA SHA-256
Opciones B y C del valor agregado del sistema.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
import hashlib
from typing import List, Optional


@dataclass(frozen=True)
class PuntajeRiesgo:
    """Objeto de Valor: puntaje normalizado entre 0 y 100."""
    puntos: int

    def __post_init__(self) -> None:
        if self.puntos < 0 or self.puntos > 100:
            raise ValueError("El puntaje de riesgo debe encontrarse entre 0 y 100.")

    def supera_umbral_congelamiento(self, umbral: int = 70) -> bool:
        return self.puntos >= umbral


class EspecificacionDeteccionColusion:
    """
    Especificacion de Dominio para evaluar sospecha de Shill Bidding (inflado artificial).
    Excluye la regla de rafaga temporal cuando el origen es AGENTE_AUTOPUJA oficial.
    """

    def evaluar(
        self,
        huella_postor: str,
        huella_vendedor: str,
        total_pujas_postor: int,
        proporcion_pujas_mismo_vendedor: float,
        segundos_desde_puja_anterior: Optional[float],
        autosuperacion_consecutiva: bool,
        origen_puja: str = "MANUAL",
    ) -> tuple[PuntajeRiesgo, List[str]]:
        puntos = 0
        reglas: List[str] = []

        if huella_postor and huella_vendedor and huella_postor == huella_vendedor:
            puntos += 60
            reglas.append("COINCIDENCIA_HUELLA_DISPOSITIVO_VENDEDOR")

        if total_pujas_postor >= 3 and proporcion_pujas_mismo_vendedor >= 0.80:
            puntos += 40
            reglas.append("AFINIDAD_EXCLUSIVA_MISMO_VENDEDOR")

        if autosuperacion_consecutiva:
            puntos += 35
            reglas.append("AUTOSUPERACION_CONSECUTIVA_ARTIFICIAL")

        if (
            origen_puja != "AGENTE_AUTOPUJA"
            and segundos_desde_puja_anterior is not None
            and 0 <= segundos_desde_puja_anterior <= 3.0
        ):
            puntos += 30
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

    def obtener_ultimo_eslabon_puja(self) -> Optional[EslabonNotarialDominio]:
        for eslabon in reversed(self.eslabones):
            if eslabon.tipo_operacion == "PUJA_REGISTRADA":
                return eslabon
        return None

    def segundos_desde_ultima_puja(self, marca_tiempo_actual: str) -> Optional[float]:
        ultimo = self.obtener_ultimo_eslabon_puja()
        if ultimo is None:
            return None
        try:
            t_prev = datetime.fromisoformat(ultimo.marca_tiempo.replace("Z", "+00:00"))
            t_act = datetime.fromisoformat(marca_tiempo_actual.replace("Z", "+00:00"))
            return max(0.0, (t_act - t_prev).total_seconds())
        except ValueError:
            return None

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


class RepositorioAuditoriaPuerto(ABC):
    @abstractmethod
    def obtener_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        pass

    @abstractmethod
    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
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

    @abstractmethod
    def registrar_interaccion_postor_vendedor(self, postor_id: str, vendedor_id: str) -> tuple[int, int]:
        """Registra una puja del postor hacia el vendedor y retorna (pujas_al_vendedor, total_pujas)."""
        pass


class PublicadorAlertasFraudePuerto(ABC):
    @abstractmethod
    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        pass
