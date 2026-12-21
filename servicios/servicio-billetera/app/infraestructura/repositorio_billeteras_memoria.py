"""
ADAPTADOR SECUNDARIO EN MEMORIA (PRUEBAS UNITARIAS Y ENTORNOS SIN BD)
"""
from decimal import Decimal
import threading
from typing import Callable, Dict, List, Optional, Set, TypeVar

from app.dominio.billetera import (
    Billetera,
    MontoDecimal,
    RepositorioBilleterasPuerto,
    RetencionGarantia,
)

T = TypeVar("T")


class RepositorioBilleterasMemoria(RepositorioBilleterasPuerto):
    def __init__(self, con_semilla: bool = True) -> None:
        self._candado = threading.RLock()
        self._almacen: Dict[str, Billetera] = {}
        self._depositos_procesados: Set[str] = set()
        self._subastas_liquidadas: Dict[str, Decimal] = {}
        if con_semilla:
            self._almacen["usr-comprador-01"] = Billetera(
                usuario_id="usr-comprador-01", saldo_total=Decimal("1200.00")
            )

    def obtener_o_crear(self, usuario_id: str) -> Billetera:
        with self._candado:
            if usuario_id not in self._almacen:
                self._almacen[usuario_id] = Billetera(usuario_id=usuario_id, saldo_total=Decimal("0.00"))
            return self._almacen[usuario_id]

    def guardar(self, billetera: Billetera) -> None:
        with self._candado:
            self._almacen[billetera.usuario_id] = billetera

    def actualizar(self, usuario_id: str, operacion: Callable[[Billetera], T]) -> T:
        with self._candado:
            billetera = self.obtener_o_crear(usuario_id)
            resultado = operacion(billetera)
            self.guardar(billetera)
            return resultado

    def registrar_deposito_idempotente(
        self, usuario_id: str, monto: MontoDecimal, referencia: str
    ) -> Billetera:
        with self._candado:
            billetera = self.obtener_o_crear(usuario_id)
            clave = f"{usuario_id}:{referencia}"
            if clave in self._depositos_procesados:
                return billetera
            billetera.depositar_fondos(monto)
            self._depositos_procesados.add(clave)
            return billetera

    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        with self._candado:
            for billetera in self._almacen.values():
                if retencion_id in billetera.retenciones:
                    return billetera
            return None

    def buscar_retencion_por_referencia(self, referencia_transaccion: str) -> Optional[RetencionGarantia]:
        with self._candado:
            for billetera in self._almacen.values():
                encontrada = billetera.buscar_por_referencia(referencia_transaccion)
                if encontrada is not None:
                    return encontrada
            return None

    def listar_retenciones_usuario(self, usuario_id: str) -> List[RetencionGarantia]:
        with self._candado:
            billetera = self._almacen.get(usuario_id)
            if billetera is None:
                return []
            return sorted(
                billetera.retenciones.values(),
                key=lambda r: r.fecha_actualizacion,
                reverse=True,
            )

    def liquidar_adjudicacion_atomica(
        self,
        subasta_id: str,
        ganador_id: str,
        vendedor_id: str,
        retencion_id: str,
        monto_final: MontoDecimal,
    ) -> Decimal:
        with self._candado:
            if subasta_id in self._subastas_liquidadas:
                return self._subastas_liquidadas[subasta_id]
            comprador = self.obtener_o_crear(ganador_id)
            vendedor = self.obtener_o_crear(vendedor_id)
            debitado = comprador.ejecutar_garantia_adjudicada(retencion_id, monto_final)
            vendedor.acreditar_liquidacion_venta(MontoDecimal(debitado))
            self._subastas_liquidadas[subasta_id] = debitado
            return debitado
