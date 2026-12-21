import unittest

from fastapi import HTTPException
from starlette.requests import Request

from app.principal import validar_propietario


def crear_solicitud(usuario_id: str | None) -> Request:
    headers = [] if usuario_id is None else [(b"x-usuario-id", usuario_id.encode())]
    return Request({"type": "http", "headers": headers})


class PruebasAutorizacionBilletera(unittest.TestCase):
    def test_permite_acceso_a_la_propia_cuenta(self) -> None:
        validar_propietario("usr-ana", crear_solicitud("usr-ana"))

    def test_rechaza_acceso_a_otra_cuenta(self) -> None:
        with self.assertRaises(HTTPException) as contexto:
            validar_propietario("usr-otra", crear_solicitud("usr-ana"))
        self.assertEqual(contexto.exception.status_code, 403)

    def test_rechaza_solicitudes_sin_identidad_de_gateway(self) -> None:
        with self.assertRaises(HTTPException) as contexto:
            validar_propietario("usr-ana", crear_solicitud(None))
        self.assertEqual(contexto.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
