from contextlib import contextmanager
from typing import Callable, Iterator, Optional, TypeVar

import psycopg2

from app.dominio.billetera import Billetera, MontoDecimal, RepositorioBilleterasPuerto, RetencionGarantia

T = TypeVar("T")


class RepositorioBilleterasPostgres(RepositorioBilleterasPuerto):
    def __init__(self, url_conexion: str) -> None:
        if not url_conexion:
            raise ValueError("La variable BD_BILLETERA_URL es obligatoria.")
        self._url_conexion = url_conexion

    def inicializar(self) -> None:
        with self._conexion() as conexion:
            with conexion.cursor() as cursor:
                cursor.execute(
                    """
                    CREATE TABLE IF NOT EXISTS billeteras (
                        usuario_id TEXT PRIMARY KEY,
                        saldo_total NUMERIC(12, 2) NOT NULL DEFAULT 0
                    )
                    """
                )
                cursor.execute(
                    """
                    CREATE TABLE IF NOT EXISTS retenciones_garantia (
                        retencion_id TEXT PRIMARY KEY,
                        usuario_id TEXT NOT NULL REFERENCES billeteras(usuario_id) ON DELETE CASCADE,
                        subasta_id TEXT NOT NULL,
                        monto_retenido NUMERIC(12, 2) NOT NULL,
                        referencia_transaccion TEXT NOT NULL,
                        estado TEXT NOT NULL
                    )
                    """
                )
                cursor.execute(
                    "CREATE INDEX IF NOT EXISTS idx_retenciones_garantia_usuario ON retenciones_garantia(usuario_id)"
                )
                cursor.execute(
                    "INSERT INTO billeteras (usuario_id, saldo_total) VALUES (%s, %s) "
                    "ON CONFLICT (usuario_id) DO NOTHING",
                    ("usr-comprador-01", "1200.00"),
                )

    def obtener_o_crear(self, usuario_id: str) -> Billetera:
        with self._conexion() as conexion:
            with conexion.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO billeteras (usuario_id) VALUES (%s) ON CONFLICT (usuario_id) DO NOTHING",
                    (usuario_id,),
                )
                return self._cargar(cursor, usuario_id)

    def guardar(self, billetera: Billetera) -> None:
        with self._conexion() as conexion:
            with conexion.cursor() as cursor:
                self._guardar(cursor, billetera)

    def actualizar(self, usuario_id: str, operacion: Callable[[Billetera], T]) -> T:
        with self._conexion() as conexion:
            with conexion.cursor() as cursor:
                cursor.execute(
                    "INSERT INTO billeteras (usuario_id) VALUES (%s) ON CONFLICT (usuario_id) DO NOTHING",
                    (usuario_id,),
                )
                cursor.execute(
                    "SELECT usuario_id FROM billeteras WHERE usuario_id = %s FOR UPDATE",
                    (usuario_id,),
                )
                billetera = self._cargar(cursor, usuario_id)
                resultado = operacion(billetera)
                self._guardar(cursor, billetera)
                return resultado

    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        with self._conexion() as conexion:
            with conexion.cursor() as cursor:
                cursor.execute(
                    "SELECT usuario_id FROM retenciones_garantia WHERE retencion_id = %s",
                    (retencion_id,),
                )
                fila = cursor.fetchone()
                return self._cargar(cursor, fila[0]) if fila else None

    @contextmanager
    def _conexion(self) -> Iterator[psycopg2.extensions.connection]:
        conexion = psycopg2.connect(self._url_conexion)
        try:
            with conexion:
                yield conexion
        finally:
            conexion.close()

    def _cargar(self, cursor: psycopg2.extensions.cursor, usuario_id: str) -> Billetera:
        cursor.execute("SELECT saldo_total FROM billeteras WHERE usuario_id = %s", (usuario_id,))
        fila = cursor.fetchone()
        if fila is None:
            raise LookupError(f"No existe la billetera del usuario {usuario_id}.")

        billetera = Billetera(usuario_id=usuario_id, saldo_total=fila[0])
        cursor.execute(
            """SELECT retencion_id, usuario_id, subasta_id, monto_retenido,
                      referencia_transaccion, estado
               FROM retenciones_garantia WHERE usuario_id = %s""",
            (usuario_id,),
        )
        for retencion_id, usuario, subasta_id, monto, referencia, estado in cursor.fetchall():
            billetera.retenciones[retencion_id] = RetencionGarantia(
                retencion_id=retencion_id,
                usuario_id=usuario,
                subasta_id=subasta_id,
                monto_retenido=MontoDecimal(monto),
                referencia_transaccion=referencia,
                estado=estado,
            )
        return billetera

    def _guardar(self, cursor: psycopg2.extensions.cursor, billetera: Billetera) -> None:
        cursor.execute(
            """INSERT INTO billeteras (usuario_id, saldo_total) VALUES (%s, %s)
               ON CONFLICT (usuario_id) DO UPDATE SET saldo_total = EXCLUDED.saldo_total""",
            (billetera.usuario_id, billetera.saldo_total),
        )
        for retencion in billetera.retenciones.values():
            cursor.execute(
                """INSERT INTO retenciones_garantia
                   (retencion_id, usuario_id, subasta_id, monto_retenido, referencia_transaccion, estado)
                   VALUES (%s, %s, %s, %s, %s, %s)
                   ON CONFLICT (retencion_id) DO UPDATE SET
                     usuario_id = EXCLUDED.usuario_id,
                     subasta_id = EXCLUDED.subasta_id,
                     monto_retenido = EXCLUDED.monto_retenido,
                     referencia_transaccion = EXCLUDED.referencia_transaccion,
                     estado = EXCLUDED.estado""",
                (
                    retencion.retencion_id,
                    retencion.usuario_id,
                    retencion.subasta_id,
                    retencion.monto_retenido.valor,
                    retencion.referencia_transaccion,
                    retencion.estado,
                ),
            )
