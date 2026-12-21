"""
CAPA DE DOMINIO PURO: BILLETERA Y GARANTIA ESCROW (OPCION B + PATRON SAGA)
Sin dependencias de FastAPI, HTTP ni controladores SQL.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Callable, Dict, List, Optional, TypeVar


T = TypeVar("T")


class FondosInsuficientesGarantiaExcepcion(Exception):
    def __init__(self, disponible: Decimal, requerido: Decimal):
        super().__init__(
            f"Saldo disponible insuficiente ({disponible}) para cubrir la garantia Escrow requerida ({requerido})."
        )


class MontoMonetarioInvalidoExcepcion(Exception):
    def __init__(self, detalle: str):
        super().__init__(f"El monto monetario es invalido: {detalle}.")


class RetencionNoEncontradaExcepcion(Exception):
    def __init__(self, retencion_id: str):
        super().__init__(f"No existe la retencion de garantia '{retencion_id}'.")


class EstadoRetencionInvalidoExcepcion(Exception):
    def __init__(self, retencion_id: str, estado_actual: str):
        super().__init__(
            f"La retencion '{retencion_id}' no puede modificarse porque su estado actual es '{estado_actual}'."
        )


def marca_tiempo_utc() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class MontoDecimal:
    """Objeto de Valor: garantiza precision financiera finita de dos decimales."""
    valor: Decimal

    def __init__(self, numero: float | str | Decimal):
        try:
            decimal_base = Decimal(str(numero))
        except (InvalidOperation, ValueError, TypeError) as exc:
            raise MontoMonetarioInvalidoExcepcion(str(numero)) from exc

        if not decimal_base.is_finite():
            raise MontoMonetarioInvalidoExcepcion("el valor debe ser finito")

        convertido = decimal_base.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if convertido < Decimal("0.00"):
            raise MontoMonetarioInvalidoExcepcion(f"{convertido} no puede ser negativo")
        object.__setattr__(self, "valor", convertido)


class PoliticaPorcentajeGarantia:
    """Politica de Dominio: determina cuanto saldo retener en custodia por cada puja."""

    def __init__(self, porcentaje: Decimal = Decimal("0.10")):
        if not porcentaje.is_finite() or porcentaje <= Decimal("0.00") or porcentaje > Decimal("1.00"):
            raise MontoMonetarioInvalidoExcepcion("el porcentaje de garantia debe estar entre 0 y 1")
        self.porcentaje = porcentaje

    def calcular_retencion(self, monto_puja: MontoDecimal) -> MontoDecimal:
        if monto_puja.valor <= Decimal("0.00"):
            raise MontoMonetarioInvalidoExcepcion("el monto de la puja debe ser mayor a cero")
        calculado = (monto_puja.valor * self.porcentaje).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if calculado < Decimal("0.01"):
            calculado = Decimal("0.01")
        return MontoDecimal(calculado)


@dataclass
class RetencionGarantia:
    """Entidad de Dominio: bloqueo Escrow vinculado a una puja."""
    retencion_id: str
    usuario_id: str
    subasta_id: str
    monto_puja: MontoDecimal
    monto_retenido: MontoDecimal
    referencia_transaccion: str
    estado: str = "RETENIDO"  # RETENIDO | LIBERADO | EJECUTADO
    motivo: str = "Retencion preventiva de garantia para puja"
    fecha_actualizacion: str = field(default_factory=marca_tiempo_utc)


@dataclass
class Billetera:
    """Raiz de Agregado: controla invariantes de saldo total, retenido y disponible."""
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
            raise MontoMonetarioInvalidoExcepcion("el deposito debe ser estrictamente mayor a cero")
        self.saldo_total = (self.saldo_total + monto.valor).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    def acreditar_liquidacion_venta(self, monto: MontoDecimal) -> None:
        if monto.valor > Decimal("0.00"):
            self.saldo_total = (self.saldo_total + monto.valor).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    def buscar_por_referencia(self, referencia_transaccion: str) -> Optional[RetencionGarantia]:
        for retencion in self.retenciones.values():
            if retencion.referencia_transaccion == referencia_transaccion:
                return retencion
        return None

    def retener_garantia(
        self,
        retencion_id: str,
        subasta_id: str,
        monto_puja: MontoDecimal,
        referencia_transaccion: str,
        politica: PoliticaPorcentajeGarantia = PoliticaPorcentajeGarantia(),
    ) -> RetencionGarantia:
        if not referencia_transaccion.strip():
            raise MontoMonetarioInvalidoExcepcion("la referencia de transaccion es obligatoria")

        existente = self.buscar_por_referencia(referencia_transaccion)
        if existente is not None:
            return existente

        requerido = politica.calcular_retencion(monto_puja)
        if self.saldo_disponible < requerido.valor:
            raise FondosInsuficientesGarantiaExcepcion(self.saldo_disponible, requerido.valor)

        retencion = RetencionGarantia(
            retencion_id=retencion_id,
            usuario_id=self.usuario_id,
            subasta_id=subasta_id,
            monto_puja=monto_puja,
            monto_retenido=requerido,
            referencia_transaccion=referencia_transaccion,
        )
        self.retenciones[retencion_id] = retencion
        return retencion

    def liberar_garantia(self, retencion_id: str, motivo: str = "Garantia liberada") -> RetencionGarantia:
        """Accion de compensacion Saga o liberacion automatica por superacion de puja."""
        retencion = self.retenciones.get(retencion_id)
        if retencion is None:
            raise RetencionNoEncontradaExcepcion(retencion_id)
        if retencion.estado == "EJECUTADO":
            raise EstadoRetencionInvalidoExcepcion(retencion_id, retencion.estado)
        if retencion.estado == "RETENIDO":
            retencion.estado = "LIBERADO"
            retencion.motivo = motivo or "Garantia liberada"
            retencion.fecha_actualizacion = marca_tiempo_utc()
        return retencion

    def ejecutar_garantia_adjudicada(self, retencion_id: str, monto_final: MontoDecimal) -> Decimal:
        """
        Liquida la garantia del postor ganador al adjudicarse la subasta.
        Es idempotente si la retencion ya fue ejecutada.
        """
        retencion = self.retenciones.get(retencion_id)
        if retencion is None:
            raise RetencionNoEncontradaExcepcion(retencion_id)
        if retencion.estado == "EJECUTADO":
            return Decimal("0.00")
        if retencion.estado != "RETENIDO":
            raise EstadoRetencionInvalidoExcepcion(retencion_id, retencion.estado)

        otros_retenidos = sum(
            (
                r.monto_retenido.valor
                for r in self.retenciones.values()
                if r.estado == "RETENIDO" and r.retencion_id != retencion_id
            ),
            Decimal("0.00"),
        )
        maximo_ejecutable = max(Decimal("0.00"), self.saldo_total - otros_retenidos)
        monto_debitado = min(maximo_ejecutable, monto_final.valor).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )

        self.saldo_total = (self.saldo_total - monto_debitado).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        retencion.estado = "EJECUTADO"
        retencion.motivo = f"Subasta adjudicada; liquidado {monto_debitado}"
        retencion.fecha_actualizacion = marca_tiempo_utc()
        return monto_debitado


class RepositorioBilleterasPuerto(ABC):
    """Puerto Secundario (Salida): persistencia transaccional del agregado Billetera."""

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
    def registrar_deposito_idempotente(self, usuario_id: str, monto: MontoDecimal, referencia: str) -> Billetera:
        pass

    @abstractmethod
    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        pass

    @abstractmethod
    def buscar_retencion_por_referencia(self, referencia_transaccion: str) -> Optional[RetencionGarantia]:
        pass

    @abstractmethod
    def listar_retenciones_usuario(self, usuario_id: str) -> List[RetencionGarantia]:
        pass

    @abstractmethod
    def liquidar_adjudicacion_atomica(
        self,
        subasta_id: str,
        ganador_id: str,
        vendedor_id: str,
        retencion_id: str,
        monto_final: MontoDecimal,
    ) -> Decimal:
        pass
