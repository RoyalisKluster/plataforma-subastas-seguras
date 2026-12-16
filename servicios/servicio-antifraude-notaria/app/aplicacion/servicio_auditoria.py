"""
CAPA DE APLICACION: CASOS DE USO DE AUDITORIA NOTARIAL Y DETECCION ANTIFRAUDE
"""
from dataclasses import dataclass
from datetime import datetime, timezone
import os
from typing import List, Optional
import uuid

from app.dominio.notaria_antifraude import (
    AlertaFraudeDominio,
    CadenaNotarialSubasta,
    EspecificacionDeteccionColusion,
    PublicadorAlertasFraudePuerto,
    RepositorioAuditoriaPuerto,
)


@dataclass
class ComandoEvaluarPujaRegistrada:
    subasta_id: str
    bien_id: str
    vendedor_id: str
    postor_id: str
    monto: float
    origen: str = "MANUAL"
    marca_tiempo: str = ""
    huella_postor: str = ""
    huella_vendedor: str = ""


class PublicadorAlertasNulo(PublicadorAlertasFraudePuerto):
    def publicar_alerta_congelamiento(self, alerta: AlertaFraudeDominio) -> None:
        pass


class ServicioAplicacionAuditoria:
    def __init__(
        self,
        repositorio: RepositorioAuditoriaPuerto,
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

    def consultar_cadena(self, subasta_id: str) -> Optional[CadenaNotarialSubasta]:
        return self.repositorio.obtener_cadena(subasta_id)

    def listar_cadenas(self) -> List[CadenaNotarialSubasta]:
        return self.repositorio.listar_cadenas()

    def listar_alertas(
        self, subasta_id: Optional[str] = None, puntaje_minimo: int = 0
    ) -> List[AlertaFraudeDominio]:
        todas = self.repositorio.listar_alertas()
        return [
            a
            for a in todas
            if (subasta_id is None or a.subasta_id == subasta_id) and a.puntaje_riesgo >= puntaje_minimo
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
        cadena = self.repositorio.obtener_cadena(comando.subasta_id)
        if cadena is None:
            cadena = CadenaNotarialSubasta(
                subasta_id=comando.subasta_id, bien_id=comando.bien_id or "bien-registrado"
            )
            cadena.agregar_eslabon("APERTURA_SUBASTA", None, 0.0, instante)

        ultimo_eslabon_puja = cadena.obtener_ultimo_eslabon_puja()
        segundos_previos = cadena.segundos_desde_ultima_puja(instante)
        autosuperacion = (
            ultimo_eslabon_puja is not None and ultimo_eslabon_puja.postor_id == comando.postor_id
        )

        cadena.agregar_eslabon("PUJA_REGISTRADA", comando.postor_id, comando.monto, instante)
        self.repositorio.guardar_cadena(cadena)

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

    def procesar_cierre_subasta(
        self,
        subasta_id: str,
        bien_id: str,
        ganador_id: Optional[str],
        monto_final: float,
        fecha_cierre: str = "",
    ) -> CadenaNotarialSubasta:
        instante = fecha_cierre or datetime.now(timezone.utc).isoformat()
        cadena = self.repositorio.obtener_cadena(subasta_id)
        if cadena is None:
            cadena = CadenaNotarialSubasta(subasta_id=subasta_id, bien_id=bien_id or "bien-adjudicado")
            cadena.agregar_eslabon("APERTURA_SUBASTA", None, 0.0, instante)
        cadena.sellar_adjudicacion(ganador_id=ganador_id, monto_final=monto_final, marca_tiempo=instante)
        self.repositorio.guardar_cadena(cadena)
        return cadena
