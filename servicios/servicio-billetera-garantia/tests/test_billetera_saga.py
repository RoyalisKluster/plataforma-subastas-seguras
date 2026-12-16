import json
import unittest
from decimal import Decimal

from app.aplicacion.servicio_billetera import ServicioAplicacionBilletera
from app.dominio.billetera import (
    EstadoRetencionInvalidoExcepcion,
    FondosInsuficientesGarantiaExcepcion,
)
from app.infraestructura.consumidor_eventos_rabbitmq import procesar_mensaje_evento
from app.infraestructura.repositorio_billeteras_memoria import RepositorioBilleterasMemoria


class PruebasBilleteraYSagaEscrow(unittest.TestCase):
    def setUp(self) -> None:
        self.repositorio = RepositorioBilleterasMemoria(con_semilla=False)
        self.servicio = ServicioAplicacionBilletera(
            self.repositorio, porcentaje_garantia=Decimal("0.10")
        )

    def test_deposito_retencion_idempotente_y_rechazo_por_saldo(self) -> None:
        self.servicio.depositar("usr-1", 100.00, "dep-unico-1")
        # Reintento con misma referencia no debe duplicar saldo
        billetera = self.servicio.depositar("usr-1", 100.00, "dep-unico-1")
        self.assertEqual(billetera.saldo_total, Decimal("100.00"))

        ret1 = self.servicio.retener_garantia_puja("usr-1", "sub-1", 600.00, "ref-puja-1")
        ret2 = self.servicio.retener_garantia_puja("usr-1", "sub-1", 600.00, "ref-puja-1")
        self.assertEqual(ret1.retencion_id, ret2.retencion_id)
        self.assertEqual(ret1.monto_retenido.valor, Decimal("60.00"))

        estado = self.servicio.consultar_billetera("usr-1")
        self.assertEqual(estado.saldo_retenido, Decimal("60.00"))
        self.assertEqual(estado.saldo_disponible, Decimal("40.00"))

        # Una nueva puja de 500 requiere 50 de garantia (> 40 disponibles)
        with self.assertRaises(FondosInsuficientesGarantiaExcepcion):
            self.servicio.retener_garantia_puja("usr-1", "sub-2", 500.00, "ref-puja-2")

    def test_compensacion_saga_libera_fondos_retenidos(self) -> None:
        self.servicio.depositar("usr-2", 80.00, "dep-2")
        ret = self.servicio.retener_garantia_puja("usr-2", "sub-1", 500.00, "ref-saga-1")
        self.assertEqual(self.servicio.consultar_billetera("usr-2").saldo_disponible, Decimal("30.00"))

        liberada = self.servicio.compensar_retencion_saga(ret.retencion_id, "Puja rechazada en dominio")
        self.assertEqual(liberada.estado, "LIBERADO")
        self.assertEqual(self.servicio.consultar_billetera("usr-2").saldo_disponible, Decimal("80.00"))

    def test_eventos_rabbitmq_liberan_superado_y_liquidan_adjudicacion(self) -> None:
        self.servicio.depositar("usr-perdedor", 200.00, "dep-p")
        self.servicio.depositar("usr-ganador", 600.00, "dep-g")

        ret_perdedor = self.servicio.retener_garantia_puja("usr-perdedor", "sub-99", 500.00, "ref-p")
        ret_ganador = self.servicio.retener_garantia_puja("usr-ganador", "sub-99", 550.00, "ref-g")

        evento_superado = json.dumps(
            {
                "tipoEvento": "subasta.postor.superado",
                "subastaId": "sub-99",
                "postorId": "usr-perdedor",
                "retencionId": ret_perdedor.retencion_id,
            }
        ).encode("utf-8")
        procesar_mensaje_evento(evento_superado, self.servicio)
        self.assertEqual(
            self.servicio.consultar_billetera("usr-perdedor").saldo_disponible, Decimal("200.00")
        )

        evento_cierre = json.dumps(
            {
                "tipoEvento": "subasta.cerrada.adjudicada",
                "subastaId": "sub-99",
                "bienId": "bien-99",
                "vendedorId": "usr-vendedor",
                "postorId": "usr-ganador",
                "montoFinal": 550.00,
                "retencionId": ret_ganador.retencion_id,
            }
        ).encode("utf-8")
        procesar_mensaje_evento(evento_cierre, self.servicio)
        # Reentrega duplicada del broker debe ser idempotente
        procesar_mensaje_evento(evento_cierre, self.servicio)

        self.assertEqual(self.servicio.consultar_billetera("usr-ganador").saldo_total, Decimal("50.00"))
        self.assertEqual(self.servicio.consultar_billetera("usr-ganador").saldo_retenido, Decimal("0.00"))
        self.assertEqual(self.servicio.consultar_billetera("usr-vendedor").saldo_total, Decimal("550.00"))

        with self.assertRaises(EstadoRetencionInvalidoExcepcion):
            self.servicio.compensar_retencion_saga(ret_ganador.retencion_id, "Intento tardio")


if __name__ == "__main__":
    unittest.main()
