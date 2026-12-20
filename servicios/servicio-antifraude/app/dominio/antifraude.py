"""
CAPA DE DOMINIO PURO: DETECCION ANTIFRAUDE (SHILL BIDDING)
Responsabilidad unica: evaluar colusion y emitir alertas de congelamiento.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass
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


@dataclass
class EstadoRecienteSubasta:
    ultimo_postor_id: Optional[str] = None
    ultima_marca_tiempo: Optional[str] = None


class RepositorioAntifraudePuerto(ABC):
    @abstractmethod
    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        pass

    @abstractmethod
    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        pass

    @abstractmethod
    def obtener_estado_subasta(self, subasta_id: str) -> EstadoRecienteSubasta:
        pass

    @abstractmethod
    def actualizar_estado_subasta(
        self, subasta_id: str, postor_id: str, marca_tiempo: str
    ) -> None:
        pass

    @abstractmethod
    def registrar_interaccion_postor_vendedor(
        self, postor_id: str, vendedor_id: str
    ) -> tuple[int, int]:
        pass


class PublicadorAlertasFraudePuerto(ABC):
    @abstractmethod
    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        pass
