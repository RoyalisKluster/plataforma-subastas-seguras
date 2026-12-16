"""
CAPA DE DOMINIO PURO: BILLETERA Y GARANTIA ESCROW (OPCION B + PATRON SAGA)
Sin dependencias de FastAPI, HTTP ni controladores SQL.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from decimal import Decimal, ROUND_HALF_UP
from typing import Callable, Dict, Optional, TypeVar

T = TypeVar("T")


class FondosInsuficientesGarantiaExcepcion(Exception):
    def __init__(self, disponible: Decimal, requerido: Decimal):
        super().__init__(
            f"Saldo disponible insuficiente ({disponible}) para cubrir la garantia Escrow requerida ({requerido})."
        )


class MontoMonetarioInvalidoExcepcion(Exception):
    def __init__(self, valor: Decimal):
        super().__init__(f"El monto monetario ({valor}) debe ser mayor a cero.")


@dataclass(frozen=True)
class MontoDecimal:
    """Objeto de Valor: garantiza precision financiera de dos decimales."""
    valor: Decimal

    def __init__(self, numero: float | str | Decimal):
        convertido = Decimal(str(numero)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if convertido < Decimal("0.00"):
            raise MontoMonetarioInvalidoExcepcion(convertido)
        object.__setattr__(self, "valor", convertido)


class PoliticaPorcentajeGarantia:
    """Politica de Dominio: determina cuanto saldo retener por cada puja."""
    def __init__(self, porcentaje: Decimal = Decimal("0.10")):
        self.porcentaje = porcentaje

    def calcular_retencion(self, monto_puja: MontoDecimal) -> MontoDecimal:
        calculado = (monto_puja.valor * self.porcentaje).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        return MontoDecimal(calculado)


@dataclass
class RetencionGarantia:
    """Entidad de Dominio: bloqueo Escrow vinculado a una puja."""
    retencion_id: str
    usuario_id: str
    subasta_id: str
    monto_retenido: MontoDecimal
    referencia_transaccion: str
    estado: str = "RETENIDO"  # RETENIDO | LIBERADO | EJECUTADO


@dataclass
class Billetera:
    """Raiz de Agregado: controla invariantes de saldo total vs saldo retenido."""
    usuario_id: str
    saldo_total: Decimal = Decimal("0.00")
    retenciones: Dict[str, RetencionGarantia] = field(default_factory=dict)

    @property
    def saldo_retenido(self) -> Decimal:
        return sum(
            (r.monto_retenido.valor for r in self.retenciones.values() if r.estado == "RETENIDO"),
            Decimal("0.00"),
        )

    @property
    def saldo_disponible(self) -> Decimal:
        return self.saldo_total - self.saldo_retenido

    def depositar_fondos(self, monto: MontoDecimal) -> None:
        if monto.valor <= Decimal("0.00"):
            raise MontoMonetarioInvalidoExcepcion(monto.valor)
        self.saldo_total += monto.valor

    def retener_garantia(
        self,
        retencion_id: str,
        subasta_id: str,
        monto_puja: MontoDecimal,
        referencia_transaccion: str,
        politica: PoliticaPorcentajeGarantia = PoliticaPorcentajeGarantia(),
    ) -> RetencionGarantia:
        requerido = politica.calcular_retencion(monto_puja)
        if self.saldo_disponible < requerido.valor:
            raise FondosInsuficientesGarantiaExcepcion(self.saldo_disponible, requerido.valor)

        retencion = RetencionGarantia(
            retencion_id=retencion_id,
            usuario_id=self.usuario_id,
            subasta_id=subasta_id,
            monto_retenido=requerido,
            referencia_transaccion=referencia_transaccion,
        )
        self.retenciones[retencion_id] = retencion
        return retencion

    def liberar_garantia(self, retencion_id: str) -> None:
        """Accion de compensacion Saga o liberacion por superacion de puja."""
        retencion = self.retenciones.get(retencion_id)
        if retencion and retencion.estado == "RETENIDO":
            retencion.estado = "LIBERADO"


class RepositorioBilleterasPuerto(ABC):
    """Puerto Secundario (Salida): persistencia del agregado Billetera."""

    @abstractmethod
    def obtener_o_crear(self, usuario_id: str) -> Billetera:
        pass

    @abstractmethod
    def guardar(self, billetera: Billetera) -> None:
        pass

    @abstractmethod
    def actualizar(self, usuario_id: str, operacion: Callable[[Billetera], T]) -> T:
        pass

    @abstractmethod
    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        pass
