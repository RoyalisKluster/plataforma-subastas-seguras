"""
ADAPTADOR SECUNDARIO POSTGRESQL: PERSISTENCIA ACID DE BILLETERAS Y GARANTIAS ESCROW
"""
from contextlib import contextmanager
from decimal import Decimal
import os
from typing import Dict, Iterator, List, Optional
from psycopg2 import pool

from app.dominio.billetera import (
    Billetera,
    MontoDecimal,
    RepositorioBilleterasPuerto,
    RetencionGarantia,
)


class RepositorioBilleterasPostgres(RepositorioBilleterasPuerto):
    def __init__(self, url_bd: Optional[str] = None) -> None:
        self._url_bd = url_bd or os.getenv("BD_BILLETERA_URL", "")
        if not self._url_bd:
            raise RuntimeError("La variable BD_BILLETERA_URL es obligatoria para PostgreSQL.")
        self._grupo: Optional[pool.ThreadedConnectionPool] = None

    def inicializar(self) -> None:
        self._grupo = pool.ThreadedConnectionPool(minconn=1, maxconn=10, dsn=self._url_bd)
        with self._transaccion() as cursor:
            cursor.execute(
                """
                CREATE TABLE IF NOT EXISTS billeteras (
                    usuario_id VARCHAR(120) PRIMARY KEY,
                    saldo_total NUMERIC(14, 2) NOT NULL DEFAULT 0.00
                );
                CREATE TABLE IF NOT EXISTS retenciones_garantia (
                    retencion_id VARCHAR(120) PRIMARY KEY,
                    usuario_id VARCHAR(120) NOT NULL REFERENCES billeteras(usuario_id) ON DELETE CASCADE,
                    subasta_id VARCHAR(120) NOT NULL,
                    monto_puja NUMERIC(14, 2) NOT NULL,
                    monto_retenido NUMERIC(14, 2) NOT NULL,
                    referencia_transaccion VARCHAR(160) UNIQUE NOT NULL,
                    estado VARCHAR(32) NOT NULL,
                    motivo TEXT NOT NULL,
                    fecha_actualizacion VARCHAR(64) NOT NULL
                );
                CREATE TABLE IF NOT EXISTS depositos_billetera (
                    clave_idempotencia VARCHAR(240) PRIMARY KEY,
                    usuario_id VARCHAR(120) NOT NULL,
                    monto NUMERIC(14, 2) NOT NULL,
                    fecha_registro TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                CREATE TABLE IF NOT EXISTS liquidaciones_subasta (
                    subasta_id VARCHAR(120) PRIMARY KEY,
                    retencion_id VARCHAR(120) NOT NULL,
                    ganador_id VARCHAR(120) NOT NULL,
                    vendedor_id VARCHAR(120) NOT NULL,
                    monto_liquidado NUMERIC(14, 2) NOT NULL,
                    fecha_liquidacion TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
            cursor.execute(
                """
                INSERT INTO billeteras (usuario_id, saldo_total)
                VALUES ('usr-comprador-01', 1200.00)
                ON CONFLICT (usuario_id) DO NOTHING;
                """
            )

    def cerrar(self) -> None:
        if self._grupo is not None:
            self._grupo.closeall()
            self._grupo = None

    @contextmanager
    def _transaccion(self) -> Iterator:
        if self._grupo is None:
            raise RuntimeError("El repositorio PostgreSQL de billeteras no ha sido inicializado.")
        conexion = self._grupo.getconn()
        try:
            with conexion:
                with conexion.cursor() as cursor:
                    yield cursor
        finally:
            self._grupo.putconn(conexion)

    def _cargar_billetera_con_cursor(self, cursor, usuario_id: str, bloquear: bool = False) -> Billetera:
        cursor.execute(
            """
            INSERT INTO billeteras (usuario_id, saldo_total)
            VALUES (%s, 0.00)
            ON CONFLICT (usuario_id) DO NOTHING;
            """,
            (usuario_id,),
        )
        consulta_billetera = "SELECT saldo_total FROM billeteras WHERE usuario_id = %s"
        if bloquear:
            consulta_billetera += " FOR UPDATE"
        cursor.execute(consulta_billetera, (usuario_id,))
        fila = cursor.fetchone()
        saldo_total = Decimal(str(fila[0])) if fila else Decimal("0.00")

        cursor.execute(
            """
            SELECT retencion_id, usuario_id, subasta_id, monto_puja, monto_retenido,
                   referencia_transaccion, estado, motivo, fecha_actualizacion
            FROM retenciones_garantia
            WHERE usuario_id = %s
            """,
            (usuario_id,),
        )
        retenciones: Dict[str, RetencionGarantia] = {}
        for r in cursor.fetchall():
            retenciones[r[0]] = RetencionGarantia(
                retencion_id=r[0],
                usuario_id=r[1],
                subasta_id=r[2],
                monto_puja=MontoDecimal(r[3]),
                monto_retenido=MontoDecimal(r[4]),
                referencia_transaccion=r[5],
                estado=r[6],
                motivo=r[7],
                fecha_actualizacion=r[8],
            )
        return Billetera(usuario_id=usuario_id, saldo_total=saldo_total, retenciones=retenciones)

    def _guardar_billetera_con_cursor(self, cursor, billetera: Billetera) -> None:
        cursor.execute(
            """
            INSERT INTO billeteras (usuario_id, saldo_total)
            VALUES (%s, %s)
            ON CONFLICT (usuario_id) DO UPDATE SET saldo_total = EXCLUDED.saldo_total;
            """,
            (billetera.usuario_id, billetera.saldo_total),
        )
        for r in billetera.retenciones.values():
            cursor.execute(
                """
                INSERT INTO retenciones_garantia (
                    retencion_id, usuario_id, subasta_id, monto_puja, monto_retenido,
                    referencia_transaccion, estado, motivo, fecha_actualizacion
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (retencion_id) DO UPDATE SET
                    estado = EXCLUDED.estado,
                    motivo = EXCLUDED.motivo,
                    fecha_actualizacion = EXCLUDED.fecha_actualizacion;
                """,
                (
                    r.retencion_id,
                    r.usuario_id,
                    r.subasta_id,
                    r.monto_puja.valor,
                    r.monto_retenido.valor,
                    r.referencia_transaccion,
                    r.estado,
                    r.motivo,
                    r.fecha_actualizacion,
                ),
            )

    def obtener_o_crear(self, usuario_id: str) -> Billetera:
        with self._transaccion() as cursor:
            return self._cargar_billetera_con_cursor(cursor, usuario_id, bloquear=False)

    def guardar(self, billetera: Billetera) -> None:
        with self._transaccion() as cursor:
            self._guardar_billetera_con_cursor(cursor, billetera)

    def registrar_deposito_idempotente(
        self, usuario_id: str, monto: MontoDecimal, referencia: str
    ) -> Billetera:
        clave = f"{usuario_id}:{referencia}"
        with self._transaccion() as cursor:
            billetera = self._cargar_billetera_con_cursor(cursor, usuario_id, bloquear=True)
            cursor.execute(
                """
                INSERT INTO depositos_billetera (clave_idempotencia, usuario_id, monto)
                VALUES (%s, %s, %s)
                ON CONFLICT (clave_idempotencia) DO NOTHING
                RETURNING clave_idempotencia;
                """,
                (clave, usuario_id, monto.valor),
            )
            insertado = cursor.fetchone()
            if insertado is not None:
                billetera.depositar_fondos(monto)
                self._guardar_billetera_con_cursor(cursor, billetera)
            return billetera

    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        with self._transaccion() as cursor:
            cursor.execute(
                "SELECT usuario_id FROM retenciones_garantia WHERE retencion_id = %s",
                (retencion_id,),
            )
            fila = cursor.fetchone()
            if fila is None:
                return None
            return self._cargar_billetera_con_cursor(cursor, fila[0], bloquear=False)

    def buscar_retencion_por_referencia(self, referencia_transaccion: str) -> Optional[RetencionGarantia]:
        with self._transaccion() as cursor:
            cursor.execute(
                """
                SELECT retencion_id, usuario_id, subasta_id, monto_puja, monto_retenido,
                       referencia_transaccion, estado, motivo, fecha_actualizacion
                FROM retenciones_garantia
                WHERE referencia_transaccion = %s
                """,
                (referencia_transaccion,),
            )
            r = cursor.fetchone()
            if r is None:
                return None
            return RetencionGarantia(
                retencion_id=r[0],
                usuario_id=r[1],
                subasta_id=r[2],
                monto_puja=MontoDecimal(r[3]),
                monto_retenido=MontoDecimal(r[4]),
                referencia_transaccion=r[5],
                estado=r[6],
                motivo=r[7],
                fecha_actualizacion=r[8],
            )

    def listar_retenciones_usuario(self, usuario_id: str) -> List[RetencionGarantia]:
        with self._transaccion() as cursor:
            cursor.execute(
                """
                SELECT retencion_id, usuario_id, subasta_id, monto_puja, monto_retenido,
                       referencia_transaccion, estado, motivo, fecha_actualizacion
                FROM retenciones_garantia
                WHERE usuario_id = %s
                ORDER BY fecha_actualizacion DESC
                """,
                (usuario_id,),
            )
            return [
                RetencionGarantia(
                    retencion_id=r[0],
                    usuario_id=r[1],
                    subasta_id=r[2],
                    monto_puja=MontoDecimal(r[3]),
                    monto_retenido=MontoDecimal(r[4]),
                    referencia_transaccion=r[5],
                    estado=r[6],
                    motivo=r[7],
                    fecha_actualizacion=r[8],
                )
                for r in cursor.fetchall()
            ]

    def liquidar_adjudicacion_atomica(
        self,
        subasta_id: str,
        ganador_id: str,
        vendedor_id: str,
        retencion_id: str,
        monto_final: MontoDecimal,
    ) -> Decimal:
        with self._transaccion() as cursor:
            cursor.execute(
                "SELECT monto_liquidado FROM liquidaciones_subasta WHERE subasta_id = %s",
                (subasta_id,),
            )
            existente = cursor.fetchone()
            if existente is not None:
                return Decimal(str(existente[0]))

            # Orden determinista de bloqueo para prevenir interbloqueos (deadlocks)
            for uid in sorted({ganador_id, vendedor_id}):
                cursor.execute(
                    """
                    INSERT INTO billeteras (usuario_id, saldo_total)
                    VALUES (%s, 0.00)
                    ON CONFLICT (usuario_id) DO NOTHING;
                    """,
                    (uid,),
                )
                cursor.execute("SELECT usuario_id FROM billeteras WHERE usuario_id = %s FOR UPDATE", (uid,))

            comprador = self._cargar_billetera_con_cursor(cursor, ganador_id, bloquear=False)
            vendedor = self._cargar_billetera_con_cursor(cursor, vendedor_id, bloquear=False)

            debitado = comprador.ejecutar_garantia_adjudicada(retencion_id, monto_final)
            vendedor.acreditar_liquidacion_venta(MontoDecimal(debitado))

            self._guardar_billetera_con_cursor(cursor, comprador)
            if vendedor_id != ganador_id:
                self._guardar_billetera_con_cursor(cursor, vendedor)

            cursor.execute(
                """
                INSERT INTO liquidaciones_subasta (
                    subasta_id, retencion_id, ganador_id, vendedor_id, monto_liquidado
                )
                VALUES (%s, %s, %s, %s, %s);
                """,
                (subasta_id, retencion_id, ganador_id, vendedor_id, debitado),
            )
            return debitado
