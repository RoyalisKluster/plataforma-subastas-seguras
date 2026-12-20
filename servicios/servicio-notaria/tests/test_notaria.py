import json
import unittest

from app.aplicacion.servicio_notaria import ServicioAplicacionNotaria
from app.dominio.notaria import EslabonNotarialDominio
from app.infraestructura.mensajeria_notaria_rabbitmq import procesar_evento_notaria
from app.infraestructura.repositorio_notaria_memoria import RepositorioNotariaMemoria


class PruebasNotariaCriptografica(unittest.TestCase):
    def setUp(self) -> None:
        self.repositorio = RepositorioNotariaMemoria(con_semilla=False)
        self.servicio = ServicioAplicacionNotaria(repositorio=self.repositorio)

    def test_encadenamiento_sha256_cierre_y_deteccion_de_alteracion(self) -> None:
        puja_1 = json.dumps(
            {
                "tipoEvento": "subasta.puja.registrada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "postorId": "usr-comp-1",
                "monto": 300.00,
                "fechaEvento": "2026-12-16T01:00:00Z",
            }
        ).encode("utf-8")
        puja_2 = json.dumps(
            {
                "tipoEvento": "subasta.puja.registrada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "postorId": "usr-comp-2",
                "monto": 330.00,
                "fechaEvento": "2026-12-16T01:00:01Z",
            }
        ).encode("utf-8")
        cierre = json.dumps(
            {
                "tipoEvento": "subasta.cerrada.adjudicada",
                "subastaId": "sub-77",
                "bienId": "bien-77",
                "postorId": "usr-comp-2",
                "montoFinal": 330.00,
                "fechaEvento": "2026-12-16T01:05:00Z",
            }
        ).encode("utf-8")

        procesar_evento_notaria(puja_1, self.servicio)
        procesar_evento_notaria(puja_2, self.servicio)
        procesar_evento_notaria(cierre, self.servicio)

        cadena = self.servicio.consultar_cadena("sub-77")
        self.assertIsNotNone(cadena)
        assert cadena is not None
        self.assertTrue(cadena.cerrada)
        self.assertEqual(cadena.ganador_id, "usr-comp-2")
        self.assertEqual(len(cadena.eslabones), 4)
        self.assertTrue(cadena.verificar_integridad())

        # Alterar un monto intermedio rompe la verificacion SHA-256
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


if __name__ == "__main__":
    unittest.main()
