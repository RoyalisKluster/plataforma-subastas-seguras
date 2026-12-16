import json
import unittest
from typing import List

from app.aplicacion.servicio_auditoria import ServicioAplicacionAuditoria
from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    EslabonNotarialDominio,
    PublicadorAlertasFraudePuerto,
)
from app.infraestructura.mensajeria_auditoria_rabbitmq import procesar_evento_auditoria
from app.infraestructura.repositorio_auditoria_memoria import RepositorioAuditoriaMemoria


class PublicadorAlertasEspia(PublicadorAlertasFraudePuerto):
    def __init__(self) -> None:
        self.emitidas: List[AlertaFraudeDominio] = []

    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        self.emitidas.append(alerta)


class PruebasAntifraudeYNotariaCriptografica(unittest.TestCase):
    def setUp(self) -> None:
        self.repositorio = RepositorioAuditoriaMemoria(con_semilla=False)
        self.publicador = PublicadorAlertasEspia()
        self.servicio = ServicioAplicacionAuditoria(
            repositorio=self.repositorio,
            publicador_alertas=self.publicador,
            umbral_congelamiento=70,
        )

    def test_encadenamiento_sha256_cierre_y_deteccion_de_alteracion(self) -> None:
        puja_1 = json.dumps(
            {
                "tipoEvento": "subasta.puja.registrada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "vendedorId": "usr-vend-1",
                "postorId": "usr-comp-1",
                "monto": 300.00,
                "origen": "MANUAL",
                "fechaEvento": "2026-12-16T01:00:00Z",
            }
        ).encode("utf-8")
        puja_2 = json.dumps(
            {
                "tipoEvento": "subasta.puja.registrada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "vendedorId": "usr-vend-1",
                "postorId": "usr-comp-2",
                "monto": 330.00,
                "origen": "AGENTE_AUTOPUJA",
                "fechaEvento": "2026-12-16T01:00:01Z",
            }
        ).encode("utf-8")
        cierre = json.dumps(
            {
                "tipoEvento": "subasta.cerrada.adjudicada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "vendedorId": "usr-vend-1",
                "postorId": "usr-comp-2",
                "montoFinal": 330.00,
                "retencionId": "ret-1",
                "fechaEvento": "2026-12-16T01:05:00Z",
            }
        ).encode("utf-8")

        procesar_evento_auditoria(puja_1, self.servicio)
        procesar_evento_auditoria(puja_2, self.servicio)
        procesar_evento_auditoria(cierre, self.servicio)

        # El agente oficial de autopuja en 1s NO debe activar alerta de rafaga fraudulenta
        self.assertEqual(len(self.publicador.emitidas), 0)

        cadena = self.servicio.consultar_cadena("sub-77")
        self.assertIsNotNone(cadena)
        assert cadena is not None
        self.assertTrue(cadena.cerrada)
        self.assertEqual(cadena.ganador_id, "usr-comp-2")
        self.assertEqual(len(cadena.eslabones), 4)
        self.assertTrue(cadena.verificar_integridad())

        # Simular manipulacion maliciosa de un monto intermedio rompe la verificacion SHA-256
        original = cadena.eslabones[1]
        cadena.eslabones[1] = EslabonNotarialDominio(
            indice=original.indice,
            subasta_id=original.subasta_id,
            tipo_operacion=original.tipo_operacion,
            postor_id=original.postor_id,
            monto=999.99,
            marca_tiempo=original.marca_tiempo,
            hash_anterior=original.hash_anterior,
            hash_actual=original.hash_actual,
        )
        self.assertFalse(cadena.verificar_integridad())

    def test_detecta_shill_bidding_y_emite_evento_de_congelamiento(self) -> None:
        # Tres pujas exclusivas hacia el mismo vendedor con autosuperacion y rafaga artificial (< 3s)
        tiempos = [
            "2026-12-16T02:00:00Z",
            "2026-12-16T02:00:10Z",
            "2026-12-16T02:00:11Z",
        ]
        for idx, t in enumerate(tiempos):
            evento = json.dumps(
                {
                    "tipoEvento": "subasta.puja.registrada",
                    "subastaId": "sub-fraude-1",
                    "bienId": "bien-f1",
                    "vendedorId": "usr-vendedor-coludido",
                    "postorId": "usr-complice",
                    "monto": 100.0 + idx * 20.0,
                    "origen": "MANUAL",
                    "fechaEvento": t,
                }
            ).encode("utf-8")
            procesar_evento_auditoria(evento, self.servicio)

        self.assertGreaterEqual(len(self.publicador.emitidas), 1)
        alerta = self.publicador.emitidas[-1]
        self.assertEqual(alerta.subasta_id, "sub-fraude-1")
        self.assertTrue(alerta.subasta_congelada)
        self.assertGreaterEqual(alerta.puntaje_riesgo, 70)
        self.assertIn("AFINIDAD_EXCLUSIVA_MISMO_VENDEDOR", alerta.reglas_activadas)
        self.assertIn("RAFAGA_ARTIFICIAL_DE_PUJAS", alerta.reglas_activadas)


if __name__ == "__main__":
    unittest.main()
