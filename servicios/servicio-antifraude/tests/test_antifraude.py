import json
import unittest
from typing import List

from app.aplicacion.servicio_antifraude import ServicioAplicacionAntifraude
from app.dominio.antifraude import AlertaFraudeDominio, PublicadorAlertasFraudePuerto
from app.infraestructura.mensajeria_antifraude_rabbitmq import procesar_evento_antifraude
from app.infraestructura.repositorio_antifraude_memoria import RepositorioAntifraudeMemoria


class PublicadorAlertasEspia(PublicadorAlertasFraudePuerto):
    def __init__(self) -> None:
        self.emitidas: List[AlertaFraudeDominio] = []

    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        self.emitidas.append(alerta)


class PruebasAntifraude(unittest.TestCase):
    def setUp(self) -> None:
        self.repositorio = RepositorioAntifraudeMemoria(con_semilla=False)
        self.publicador = PublicadorAlertasEspia()
        self.servicio = ServicioAplicacionAntifraude(
            repositorio=self.repositorio,
            publicador_alertas=self.publicador,
            umbral_congelamiento=70,
        )

    def test_no_genera_falso_positivo_con_agente_autopuja(self) -> None:
        puja_1 = json.dumps(
            {
                "tipoEvento": "subasta.puja.registrada",
                "subastaId": "sub-77",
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
                "vendedorId": "usr-vend-1",
                "postorId": "usr-comp-2",
                "monto": 330.00,
                "origen": "AGENTE_AUTOPUJA",
                "fechaEvento": "2026-12-16T01:00:01Z",
            }
        ).encode("utf-8")

        procesar_evento_antifraude(puja_1, self.servicio)
        procesar_evento_antifraude(puja_2, self.servicio)
        self.assertEqual(len(self.publicador.emitidas), 0)

    def test_detecta_shill_bidding_y_emite_congelamiento(self) -> None:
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
                    "vendedorId": "usr-vendedor-coludido",
                    "postorId": "usr-complice",
                    "monto": 100.0 + idx * 20.0,
                    "origen": "MANUAL",
                    "fechaEvento": t,
                }
            ).encode("utf-8")
            procesar_evento_antifraude(evento, self.servicio)

        self.assertGreaterEqual(len(self.publicador.emitidas), 1)
        alerta = self.publicador.emitidas[-1]
        self.assertEqual(alerta.subasta_id, "sub-fraude-1")
        self.assertTrue(alerta.subasta_congelada)
        self.assertGreaterEqual(alerta.puntaje_riesgo, 70)
        self.assertIn("AFINIDAD_EXCLUSIVA_MISMO_VENDEDOR", alerta.reglas_activadas)
        self.assertIn("RAFAGA_ARTIFICIAL_DE_PUJAS", alerta.reglas_activadas)


if __name__ == "__main__":
    unittest.main()
