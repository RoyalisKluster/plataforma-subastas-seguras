// ============================================================================
// MECANISMO DE RESILIENCIA: PATRON CIRCUIT BREAKER (UNIDAD 2)
// Interrumpe llamadas hacia un microservicio con fallos consecutivos y
// permite recuperacion automatica mediante estado SEMI_ABIERTO.
// ============================================================================

export type EstadoCircuito = 'CERRADO' | 'ABIERTO' | 'SEMI_ABIERTO';

export class DisyuntorServicio {
  private estado: EstadoCircuito = 'CERRADO';
  private fallosConsecutivos = 0;
  private instanteApertura = 0;
  private sondaEnCurso = false;

  constructor(
    public readonly nombreServicio: string,
    private readonly umbralFallos: number = 3,
    private readonly tiempoEnfriamientoMs: number = 15000,
    private readonly reloj: () => number = () => Date.now()
  ) {}

  public obtenerEstado(): EstadoCircuito {
    if (this.estado === 'ABIERTO' && this.reloj() - this.instanteApertura >= this.tiempoEnfriamientoMs) {
      return 'SEMI_ABIERTO';
    }
    return this.estado;
  }

  public obtenerFallosConsecutivos(): number {
    return this.fallosConsecutivos;
  }

  public puedeEjecutar(): boolean {
    if (this.estado === 'CERRADO') {
      return true;
    }
    if (this.estado === 'ABIERTO') {
      if (this.reloj() - this.instanteApertura >= this.tiempoEnfriamientoMs) {
        this.estado = 'SEMI_ABIERTO';
        this.sondaEnCurso = true;
        return true;
      }
      return false;
    }
    // En SEMI_ABIERTO solo se permite una solicitud sonda a la vez
    if (!this.sondaEnCurso) {
      this.sondaEnCurso = true;
      return true;
    }
    return false;
  }

  public registrarExito(): void {
    this.fallosConsecutivos = 0;
    this.estado = 'CERRADO';
    this.sondaEnCurso = false;
  }

  public registrarFallo(): void {
    this.fallosConsecutivos += 1;
    this.sondaEnCurso = false;
    if (this.estado === 'SEMI_ABIERTO' || this.fallosConsecutivos >= this.umbralFallos) {
      this.estado = 'ABIERTO';
      this.instanteApertura = this.reloj();
    }
  }
}
