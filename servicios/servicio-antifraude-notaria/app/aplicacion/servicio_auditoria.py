"""
CAPA DE APLICACION: CASOS DE USO DE AUDITORIA NOTARIAL Y DETECCION ANTIFRAUDE
"""
from datetime import datetime, timezone
from typing import List, Optional
import uuid

from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    CadenaNotarialSubasta,
    RepositorioAuditoriaPuerto,
)


class ServicioAplicacionAuditoria:
    def __init__(self, repositorio: RepositorioAuditoriaPuerto):
        self.repositorio = repositorio

    def consultar_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        return self.repositorio.obtener_cadena(subasta_id)

    def listar_alertas(self, subasta_id: Optional[str] = None, puntaje_minimo: int = 0) -> List[AlertaFraudeDominio]:
        todas = self.repositorio.listar_alertas()
        return [
            a
            for a in todas
            if (subasta_id is None or a.subasta_id == subasta_id) and a.puntaje_riesgo >= puntaje_minimo
        ]

    def registrar_alerta_manual(self, subasta_id: str, postor_id: str, motivo: str) -> AlertaFraudeDominio:
        alerta = AlertaFraudeDominio(
            alerta_id=f"alr-{uuid.uuid4().hex[:8]}",
            subasta_id=subasta_id,
            postor_sospechoso_id=postor_id,
            vendedor_id="evaluacion-manual",
            puntaje_riesgo=80,
            reglas_activadas=[motivo],
            subasta_congelada=True,
            fecha_deteccion=datetime.now(timezone.utc).isoformat(),
        )
        self.repositorio.guardar_alerta(alerta)
        return alerta

    # TODO [Integrante 2]: Implementar procesamiento automatico desde RabbitMQ:
    # 1. Al recibir `subasta.puja.registrada`: ejecutar `EspecificacionDeteccionColusion`,
    #    agregar eslabon SHA-256 a `CadenaNotarialSubasta` en MongoDB, y si supera el umbral (70 pts)
    #    publicar `antifraude.alerta.congelamiento` hacia RabbitMQ.
    # 2. Al recibir `subasta.cerrada.adjudicada`: sellar el acta final y persistir Certificado de Adjudicacion.
