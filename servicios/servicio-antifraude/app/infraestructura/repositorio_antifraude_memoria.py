"""
ADAPTADOR SECUNDARIO EN MEMORIA PARA DETECCION ANTIFRAUDE
"""
import threading
from typing import Dict, List

from app.dominio.antifraude import (
    AlertaFraudeDominio,
    EstadoRecienteSubasta,
    RepositorioAntifraudePuerto,
)


class RepositorioAntifraudeMemoria(RepositorioAntifraudePuerto):
    def __init__(self, con_semilla: bool = True) -> None:
        self._candado = threading.RLock()
        self._alertas: List[AlertaFraudeDominio] = []
        self._estados: Dict[str, EstadoRecienteSubasta] = {}
        self._afinidad: Dict[str, Dict[str, int]] = {}
        if con_semilla:
            self._alertas.append(
                AlertaFraudeDominio(
                    alerta_id="alr-demo-01",
                    subasta_id="sub-demo-01",
                    postor_sospechoso_id="usr-complice-99",
                    vendedor_id="usr-vendedor-01",
                    puntaje_riesgo=85,
                    reglas_activadas=[
                        "COINCIDENCIA_HUELLA_DISPOSITIVO_VENDEDOR",
                        "RAFAGA_ARTIFICIAL_DE_PUJAS",
                    ],
                    subasta_congelada=False,
                    fecha_deteccion="2026-12-15T22:15:00Z",
                )
            )

    def listar_alertas(self) -> List[AlertaFraudeDominio]:
        with self._candado:
            return list(reversed(self._alertas))

    def guardar_alerta(self, alerta: AlertaFraudeDominio) -> None:
        with self._candado:
            self._alertas.append(alerta)

    def obtener_estado_subasta(self, subasta_id: str) -> EstadoRecienteSubasta:
        with self._candado:
            return self._estados.get(subasta_id, EstadoRecienteSubasta())

    def actualizar_estado_subasta(
        self, subasta_id: str, postor_id: str, marca_tiempo: str
    ) -> None:
        with self._candado:
            self._estados[subasta_id] = EstadoRecienteSubasta(
                ultimo_postor_id=postor_id, ultima_marca_tiempo=marca_tiempo
            )

    def registrar_interaccion_postor_vendedor(
        self, postor_id: str, vendedor_id: str
    ) -> tuple[int, int]:
        with self._candado:
            por_vendedor = self._afinidad.setdefault(postor_id, {})
            por_vendedor[vendedor_id] = por_vendedor.get(vendedor_id, 0) + 1
            total = sum(por_vendedor.values())
            return por_vendedor[vendedor_id], total
