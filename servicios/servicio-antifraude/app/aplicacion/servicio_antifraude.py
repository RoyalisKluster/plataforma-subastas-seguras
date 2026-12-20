"""
CAPA DE APLICACION: CASOS DE USO EXCLUSIVOS DE DETECCION ANTIFRAUDE
"""
from dataclasses import dataclass
from datetime import datetime, timezone
import os
from typing import List, Optional
import uuid

from app.dominio.antifraude import (
    AlertaFraudeDominio,
    EspecificacionDeteccionColusion,
    PublicadorAlertasFraudePuerto,
    RepositorioAntifraudePuerto,
)


@dataclass
class ComandoEvaluarPujaRegistrada:
    subasta_id: str
    vendedor_id: str
    postor_id: str
    origen: str = "MANUAL"
    marca_tiempo: str = ""
    huella_postor: str = ""
    huella_vendedor: str = ""


class PublicadorAlertasNulo(PublicadorAlertasFraudePuerto):
    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        pass


def calcular_diferencia_segundos(previa: Optional[str], actual: str) -> Optional[float]:
    if not previa:
        return None
    try:
        t_prev = datetime.fromisoformat(previa.replace("Z", "+00:00"))
        t_act = datetime.fromisoformat(actual.replace("Z", "+00:00"))
        return max(0.0, (t_act - t_prev).total_seconds())
    except ValueError:
        return None


class ServicioAplicacionAntifraude:
    def __init__(
        self,
        repositorio: RepositorioAntifraudePuerto,
        publicador_alertas: Optional[PublicadorAlertasFraudePuerto] = None,
        umbral_congelamiento: Optional[int] = None,
    ):
        self.repositorio = repositorio
        self.publicador_alertas = publicador_alertas or PublicadorAlertasNulo()
        self.umbral_congelamiento = (
            umbral_congelamiento
            if umbral_congelamiento is not None
            else int(os.getenv("UMBRAL_RIESGO_CONGELAMIENTO", "70"))
        )
        self.especificacion_colusion = EspecificacionDeteccionColusion()

    def listar_alertas(
        self, subasta_id: Optional[str] = None, puntaje_minimo: int = 0
    ) -> List[AlertaFraudeDominio]:
        todas = self.repositorio.listar_alertas()
        return [
            a
            for a in todas
            if (subasta_id is None or a.subasta_id == subasta_id)
            and a.puntaje_riesgo >= puntaje_minimo
        ]

    def registrar_alerta_manual(
        self, subasta_id: str, postor_id: str, motivo: str
    ) -> AlertaFraudeDominio:
        if not subasta_id.strip() or not postor_id.strip() or not motivo.strip():
            raise ValueError("subastaId, postorSospechosoId y motivo son obligatorios.")
        alerta = AlertaFraudeDominio(
            alerta_id=f"alr-{uuid.uuid4().hex[:10]}",
            subasta_id=subasta_id.strip(),
            postor_sospechoso_id=postor_id.strip(),
            vendedor_id="auditoria-manual",
            puntaje_riesgo=85,
            reglas_activadas=[motivo.strip()],
            subasta_congelada=True,
            fecha_deteccion=datetime.now(timezone.utc).isoformat(),
        )
        self.repositorio.guardar_alerta(alerta)
        self.publicador_alertas.publicar_alerta_congelamiento(alerta)
        return alerta

    def procesar_puja_registrada(
        self, comando: ComandoEvaluarPujaRegistrada
    ) -> Optional[AlertaFraudeDominio]:
        instante = comando.marca_tiempo or datetime.now(timezone.utc).isoformat()
        estado_previo = self.repositorio.obtener_estado_subasta(comando.subasta_id)
        segundos_previos = calcular_diferencia_segundos(estado_previo.ultima_marca_tiempo, instante)
        autosuperacion = estado_previo.ultimo_postor_id == comando.postor_id

        self.repositorio.actualizar_estado_subasta(comando.subasta_id, comando.postor_id, instante)

        pujas_al_vendedor, total_pujas = self.repositorio.registrar_interaccion_postor_vendedor(
            comando.postor_id, comando.vendedor_id
        )
        proporcion = (pujas_al_vendedor / total_pujas) if total_pujas > 0 else 0.0

        puntaje, reglas = self.especificacion_colusion.evaluar(
            huella_postor=comando.huella_postor,
            huella_vendedor=comando.huella_vendedor,
            total_pujas_postor=total_pujas,
            proporcion_pujas_mismo_vendedor=proporcion,
            segundos_desde_puja_anterior=segundos_previos,
            autosuperacion_consecutiva=autosuperacion,
            origen_puja=comando.origen,
        )

        if puntaje.puntos == 0:
            return None

        congelar = puntaje.supera_umbral_congelamiento(self.umbral_congelamiento)
        alerta = AlertaFraudeDominio(
            alerta_id=f"alr-{uuid.uuid4().hex[:10]}",
            subasta_id=comando.subasta_id,
            postor_sospechoso_id=comando.postor_id,
            vendedor_id=comando.vendedor_id,
            puntaje_riesgo=puntaje.puntos,
            reglas_activadas=reglas,
            subasta_congelada=congelar,
            fecha_deteccion=instante,
        )
        self.repositorio.guardar_alerta(alerta)
        if congelar:
            self.publicador_alertas.publicar_alerta_congelamiento(alerta)
        return alerta
