"""
ADAPTADOR PRIMARIO GRAPHQL (UNIDAD 2: SCHEMA, QUERIES, MUTATIONS Y RESOLVERS)
"""
from typing import List, Optional
import strawberry

from app.aplicacion.servicio_auditoria import ServicioAplicacionAuditoria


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
    totalEslabones: int
    hashRaiz: str
    hashSelloFinal: str
    integridadVerificada: bool
    cadenaEslabones: List[EslabonNotarialGQL]


@strawberry.type
class AlertaFraudeGQL:
    alertaId: str
    subastaId: str
    postorSospechosoId: str
    vendedorId: str
    puntajeRiesgo: int
    reglasActivadas: List[str]
    subastaCongelada: bool
    fechaDeteccion: str


def crear_esquema_graphql(servicio: ServicioAplicacionAuditoria) -> strawberry.Schema:
    @strawberry.type
    class Consultas:
        @strawberry.field(description="Consulta el certificado criptografico SHA-256 de una subasta")
        def consultarCertificadoSubasta(self, subastaId: str) -> Optional[CertificadoAdjudicacionGQL]:
            cadena = servicio.consultar_cadena(subastaId)
            if not cadena or not cadena.eslabones:
                return None
            return CertificadoAdjudicacionGQL(
                certificadoId=f"cert-{cadena.subasta_id}",
                subastaId=cadena.subasta_id,
                bienId=cadena.bien_id,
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

        @strawberry.field(description="Lista alertas de fraude Shill Bidding filtradas")
        def listarAlertasFraude(
            self, subastaId: Optional[str] = None, puntajeMinimo: int = 0
        ) -> List[AlertaFraudeGQL]:
            alertas = servicio.listar_alertas(subasta_id=subastaId, puntaje_minimo=puntajeMinimo)
            return [
                AlertaFraudeGQL(
                    alertaId=a.alerta_id,
                    subastaId=a.subasta_id,
                    postorSospechosoId=a.postor_sospechoso_id,
                    vendedorId=a.vendedor_id,
                    puntajeRiesgo=a.puntaje_riesgo,
                    reglasActivadas=a.reglas_activadas,
                    subastaCongelada=a.subasta_congelada,
                    fechaDeteccion=a.fecha_deteccion,
                )
                for a in alertas
            ]

        @strawberry.field(description="Recalcula y valida toda la cadena SHA-256 de una subasta")
        def verificarCadenaNotarial(self, subastaId: str) -> bool:
            cadena = servicio.consultar_cadena(subastaId)
            return cadena.verificar_integridad() if cadena else False

    @strawberry.type
    class Mutaciones:
        @strawberry.mutation(description="Registra una alerta manual de auditoria antifraude")
        def registrarEvaluacionManualFraude(
            self, subastaId: str, postorSospechosoId: str, motivo: str
        ) -> AlertaFraudeGQL:
            a = servicio.registrar_alerta_manual(subastaId, postorSospechosoId, motivo)
            return AlertaFraudeGQL(
                alertaId=a.alerta_id,
                subastaId=a.subasta_id,
                postorSospechosoId=a.postor_sospechoso_id,
                vendedorId=a.vendedor_id,
                puntajeRiesgo=a.puntaje_riesgo,
                reglasActivadas=a.reglas_activadas,
                subastaCongelada=a.subasta_congelada,
                fechaDeteccion=a.fecha_deteccion,
            )

    return strawberry.Schema(query=Consultas, mutation=Mutaciones)
