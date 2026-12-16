"""
CAPA DE APLICACION: CASOS DE USO DE BILLETERA Y CUSTODIA ESCROW
"""
import uuid
from app.dominio.billetera import Billetera, MontoDecimal, RepositorioBilleterasPuerto, RetencionGarantia


class ServicioAplicacionBilletera:
    def __init__(self, repositorio: RepositorioBilleterasPuerto):
        self.repositorio = repositorio

    def consultar_billetera(self, usuario_id: str) -> Billetera:
        return self.repositorio.obtener_o_crear(usuario_id)

    def depositar(self, usuario_id: str, monto: float) -> Billetera:
        def depositar_en_billetera(billetera: Billetera) -> Billetera:
            billetera.depositar_fondos(MontoDecimal(monto))
            return billetera

        return self.repositorio.actualizar(usuario_id, depositar_en_billetera)

    def retener_garantia_puja(
        self, usuario_id: str, subasta_id: str, monto_puja: float, referencia: str
    ) -> RetencionGarantia:
        def retener_en_billetera(billetera: Billetera) -> RetencionGarantia:
            retencion_id = f"ret-{uuid.uuid4().hex[:10]}"
            return billetera.retener_garantia(
                retencion_id=retencion_id,
                subasta_id=subasta_id,
                monto_puja=MontoDecimal(monto_puja),
                referencia_transaccion=referencia,
            )

        return self.repositorio.actualizar(usuario_id, retener_en_billetera)

    # TODO [Integrante 2]: Implementar casos de uso completos:
    # 1. `compensar_retencion_saga(retencion_id, motivo)` con idempotencia por `referencia_transaccion`.
    # 2. `procesar_evento_postor_superado(...)` desde RabbitMQ (`subasta.postor.superado`).
    # 3. `liquidar_cierre_subasta(...)` desde RabbitMQ (`subasta.cerrada.adjudicada`) transfiriendo al vendedor.
