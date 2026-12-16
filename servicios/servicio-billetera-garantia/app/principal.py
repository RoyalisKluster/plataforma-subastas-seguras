"""
CAPA DE INFRAESTRUCTURA: ADAPTADORES FASTAPI (OPENAPI) Y REPOSITORIO BASE
"""
from decimal import Decimal
from typing import Dict, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.dominio.billetera import (
    Billetera,
    FondosInsuficientesGarantiaExcepcion,
    MontoMonetarioInvalidoExcepcion,
    RepositorioBilleterasPuerto,
)
from app.aplicacion.servicio_billetera import ServicioAplicacionBilletera


class RepositorioBilleterasMemoriaBase(RepositorioBilleterasPuerto):
    """
    Adaptador secundario inicial para el Proyecto Base.
    TODO [Integrante 2]: Implementar `RepositorioBilleterasPostgres` con transacciones ACID
    usando `BD_BILLETERA_URL` y consumidor RabbitMQ en segundo plano con `pika`.
    """

    def __init__(self) -> None:
        self._almacen: Dict[str, Billetera] = {
            "usr-comprador-01": Billetera(usuario_id="usr-comprador-01", saldo_total=Decimal("1200.00"))
        }

    def obtener_o_crear(self, usuario_id: str) -> Billetera:
        if usuario_id not in self._almacen:
            self._almacen[usuario_id] = Billetera(usuario_id=usuario_id, saldo_total=Decimal("0.00"))
        return self._almacen[usuario_id]

    def guardar(self, billetera: Billetera) -> None:
        self._almacen[billetera.usuario_id] = billetera

    def buscar_por_retencion(self, retencion_id: str) -> Optional[Billetera]:
        for billetera in self._almacen.values():
            if retencion_id in billetera.retenciones:
                return billetera
        return None


class SolicitudDeposito(BaseModel):
    monto: float
    referencia: str = "recarga-manual"


class SolicitudRetencionGarantia(BaseModel):
    usuarioId: str
    subastaId: str
    montoPuja: float
    referenciaTransaccion: str


aplicacion = FastAPI(
    title="Servicio de Billetera y Garantia Escrow (MS-3)",
    description="Microservicio Hexagonal en Python/FastAPI con documentacion OpenAPI automatica.",
    version="1.0.0",
)

aplicacion.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

repositorio_base = RepositorioBilleterasMemoriaBase()
servicio_billetera = ServicioAplicacionBilletera(repositorio_base)


@aplicacion.get("/salud", tags=["Salud"])
def verificar_salud():
    return {
        "servicio": "servicio-billetera-garantia",
        "tecnologia": "Python + FastAPI (OpenAPI)",
        "estado": "ACTIVO",
    }


@aplicacion.get("/api/v1/billeteras/{usuario_id}", tags=["Billeteras"])
def consultar_billetera(usuario_id: str):
    b = servicio_billetera.consultar_billetera(usuario_id)
    return {
        "usuarioId": b.usuario_id,
        "saldoTotal": float(b.saldo_total),
        "saldoRetenido": float(b.saldo_retenido),
        "saldoDisponible": float(b.saldo_disponible),
    }


@aplicacion.post("/api/v1/billeteras/{usuario_id}/depositos", status_code=201, tags=["Billeteras"])
def realizar_deposito(usuario_id: str, cuerpo: SolicitudDeposito):
    try:
        b = servicio_billetera.depositar(usuario_id, cuerpo.monto)
        return {
            "usuarioId": b.usuario_id,
            "saldoTotal": float(b.saldo_total),
            "saldoDisponible": float(b.saldo_disponible),
        }
    except MontoMonetarioInvalidoExcepcion as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@aplicacion.post("/api/v1/garantias/retenciones", status_code=201, tags=["Garantias Saga"])
def crear_retencion_garantia(cuerpo: SolicitudRetencionGarantia):
    try:
        r = servicio_billetera.retener_garantia_puja(
            usuario_id=cuerpo.usuarioId,
            subasta_id=cuerpo.subastaId,
            monto_puja=cuerpo.montoPuja,
            referencia=cuerpo.referenciaTransaccion,
        )
        return {
            "retencionId": r.retencion_id,
            "usuarioId": r.usuario_id,
            "subastaId": r.subasta_id,
            "montoRetenido": float(r.monto_retenido.valor),
            "estado": r.estado,
        }
    except FondosInsuficientesGarantiaExcepcion as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
