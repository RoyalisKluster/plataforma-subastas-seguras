"""
ADAPTADOR PRIMARIO GRAPHQL EXCLUSIVO DE NOTARIA CRIPTOGRAFICA (SHA-256)
"""
from typing import Callable, List, Optional
import strawberry

from app.aplicacion.servicio_notaria import ServicioAplicacionNotaria
from app.dominio.notaria import CadenaNotarialSubasta


@strawberry.type
class EslabonNotarialGQL:
    indice: int
    subastaId: str
    tipoOperacion: str
    postorId: Optional[str]
    monto: float
    marcaTiempo: str
    hashAnterior: str
    hashActual: str


@strawberry.type
class CertificadoAdjudicacionGQL:
    certificadoId: str
    subastaId: str
    bienId: str
    cerrada: bool
    ganadorId: Optional[str]
    montoFinal: float
    fechaEmision: Optional[str]
    totalEslabones: int
    hashRaiz: str
    hashSelloFinal: str
    integridadVerificada: bool
    cadenaEslabones: List[EslabonNotarialGQL]


def mapear_cadena_gql(cadena: CadenaNotarialSubasta) -> CertificadoAdjudicacionGQL:
    ultimo_monto = (
        cadena.monto_final
        if cadena.cerrada
        else (cadena.eslabones[-1].monto if cadena.eslabones else 0.0)
    )
    return CertificadoAdjudicacionGQL(
        certificadoId=f"cert-{cadena.subasta_id}",
        subastaId=cadena.subasta_id,
        bienId=cadena.bien_id,
        cerrada=cadena.cerrada,
        ganadorId=cadena.ganador_id,
        montoFinal=ultimo_monto,
        fechaEmision=cadena.fecha_emision
        or (cadena.eslabones[-1].marca_tiempo if cadena.eslabones else None),
        totalEslabones=len(cadena.eslabones),
        hashRaiz=cadena.eslabones[0].hash_actual,
        hashSelloFinal=cadena.eslabones[-1].hash_actual,
        integridadVerificada=cadena.verificar_integridad(),
        cadenaEslabones=[
            EslabonNotarialGQL(
                indice=e.indice,
                subastaId=e.subasta_id,
                tipoOperacion=e.tipo_operacion,
                postorId=e.postor_id,
                monto=e.monto,
                marcaTiempo=e.marca_tiempo,
                hashAnterior=e.hash_anterior,
                hashActual=e.hash_actual,
            )
            for e in cadena.eslabones
        ],
    )


def crear_esquema_graphql(
    proveedor_servicio: Callable[[], ServicioAplicacionNotaria]
) -> strawberry.Schema:
    @strawberry.type
    class Consultas:
        @strawberry.field(description="Consulta el certificado criptografico SHA-256 de una subasta")
        def consultarCertificadoSubasta(self, subastaId: str) -> Optional[CertificadoAdjudicacionGQL]:
            cadena = proveedor_servicio().consultar_cadena(subastaId)
            if not cadena or not cadena.eslabones:
                return None
            return mapear_cadena_gql(cadena)

        @strawberry.field(description="Lista todos los expedientes notariales SHA-256 registrados")
        def listarCertificadosNotariales(self) -> List[CertificadoAdjudicacionGQL]:
            cadenas = proveedor_servicio().listar_cadenas()
            return [mapear_cadena_gql(c) for c in cadenas if c.eslabones]

        @strawberry.field(description="Recalcula y valida toda la cadena SHA-256 de una subasta")
        def verificarCadenaNotarial(self, subastaId: str) -> bool:
            cadena = proveedor_servicio().consultar_cadena(subastaId)
            return cadena.verificar_integridad() if cadena else False

    return strawberry.Schema(query=Consultas)
