"""
CAPA DE APLICACION: CASOS DE USO DE BILLETERA Y CUSTODIA ESCROW (PATRON SAGA)
"""
from decimal import Decimal
import os
from typing import List
import uuid

from app.dominio.billetera import (
    Billetera,
    MontoDecimal,
    MontoMonetarioInvalidoExcepcion,
    PoliticaPorcentajeGarantia,
    RepositorioBilleterasPuerto,
    RetencionGarantia,
    RetencionNoEncontradaExcepcion,
)


class ServicioAplicacionBilletera:
    def __init__(
        self,
        repositorio: RepositorioBilleterasPuerto,
        porcentaje_garantia: Decimal | None = None,
    ):
        self.repositorio = repositorio
        porcentaje_cfg = porcentaje_garantia or Decimal(
            os.getenv("PORCENTAJE_GARANTIA_DEFECTO", "0.10")
        )
        self.politica_garantia = PoliticaPorcentajeGarantia(porcentaje_cfg)

    def consultar_billetera(self, usuario_id: str) -> Billetera:
        if not usuario_id or not usuario_id.strip():
            raise MontoMonetarioInvalidoExcepcion("el identificador de usuario es obligatorio")
        return self.repositorio.obtener_o_crear(usuario_id.strip())

    def depositar(self, usuario_id: str, monto: float, referencia: str = "") -> Billetera:
        if not usuario_id or not usuario_id.strip():
            raise MontoMonetarioInvalidoExcepcion("el identificador de usuario es obligatorio")
        monto_vo = MontoDecimal(monto)
        if monto_vo.valor <= Decimal("0.00"):
            raise MontoMonetarioInvalidoExcepcion("el monto a depositar debe ser mayor a cero")
        referencia_limpia = referencia.strip() if referencia and referencia.strip() else f"dep-{uuid.uuid4().hex}"
        return self.repositorio.registrar_deposito_idempotente(
            usuario_id.strip(), monto_vo, referencia_limpia
        )

    def retener_garantia_puja(
        self, usuario_id: str, subasta_id: str, monto_puja: float, referencia: str
    ) -> RetencionGarantia:
        if not usuario_id or not usuario_id.strip() or not subasta_id or not subasta_id.strip():
            raise MontoMonetarioInvalidoExcepcion("usuarioId y subastaId son obligatorios")
        if not referencia or not referencia.strip():
            raise MontoMonetarioInvalidoExcepcion("referenciaTransaccion es obligatoria")

        previa = self.repositorio.buscar_retencion_por_referencia(referencia.strip())
        if previa is not None:
            return previa

        billetera = self.repositorio.obtener_o_crear(usuario_id.strip())
        retencion_id = f"ret-{uuid.uuid4().hex[:12]}"
        retencion = billetera.retener_garantia(
            retencion_id=retencion_id,
            subasta_id=subasta_id.strip(),
            monto_puja=MontoDecimal(monto_puja),
            referencia_transaccion=referencia.strip(),
            politica=self.politica_garantia,
        )
        self.repositorio.guardar(billetera)
        return retencion

    def compensar_retencion_saga(self, retencion_id: str, motivo: str) -> RetencionGarantia:
        billetera = self.repositorio.buscar_por_retencion(retencion_id)
        if billetera is None:
            raise RetencionNoEncontradaExcepcion(retencion_id)
        retencion = billetera.liberar_garantia(
            retencion_id, motivo.strip() if motivo else "Compensacion Saga de puja fallida"
        )
        self.repositorio.guardar(billetera)
        return retencion

    def listar_retenciones_usuario(self, usuario_id: str) -> List[RetencionGarantia]:
        return self.repositorio.listar_retenciones_usuario(usuario_id.strip())

    def procesar_evento_postor_superado(self, subasta_id: str, retencion_id: str) -> bool:
        billetera = self.repositorio.buscar_por_retencion(retencion_id)
        if billetera is None:
            return False
        billetera.liberar_garantia(
            retencion_id, f"Garantia liberada al ser superada la oferta en subasta {subasta_id}"
        )
        self.repositorio.guardar(billetera)
        return True

    def liquidar_cierre_subasta(
        self,
        subasta_id: str,
        vendedor_id: str,
        ganador_id: str,
        retencion_id: str,
        monto_final: float,
    ) -> Decimal:
        return self.repositorio.liquidar_adjudicacion_atomica(
            subasta_id=subasta_id,
            ganador_id=ganador_id,
            vendedor_id=vendedor_id,
            retencion_id=retencion_id,
            monto_final=MontoDecimal(monto_final),
        )
