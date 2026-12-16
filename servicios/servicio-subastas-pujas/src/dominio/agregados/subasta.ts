// ============================================================================
// NUCLEO DE DOMINIO DDD: SUBASTAS Y PUJAS (CORE DOMAIN - UNIDAD 1)
// Incluye Entidades, Raiz de Agregado, Objetos de Valor, Politicas,
// Especificaciones y Excepciones de Dominio en espanol.
// ============================================================================

export type EstadoSubasta = 'ACTIVA' | 'CONGELADA_POR_FRAUDE' | 'CERRADA' | 'DESIERTA';
export type OrigenPuja = 'MANUAL' | 'AGENTE_AUTOPUJA';

export class AutopujaVendedorProhibidaExcepcion extends Error {
  constructor() {
    super('El vendedor propietario del bien no tiene permitido pujar en su propia subasta.');
    this.name = 'AutopujaVendedorProhibidaExcepcion';
  }
}

export class PujaInferiorAlIncrementoMinimoExcepcion extends Error {
  constructor(minimoRequerido: number) {
    super(`El monto ofertado debe ser al menos igual a ${minimoRequerido.toFixed(2)}.`);
    this.name = 'PujaInferiorAlIncrementoMinimoExcepcion';
  }
}

export class SubastaNoActivaExcepcion extends Error {
  constructor(estadoActual: EstadoSubasta) {
    super(`La subasta no admite pujas porque su estado actual es '${estadoActual}'.`);
    this.name = 'SubastaNoActivaExcepcion';
  }
}

/** Objeto de Valor: Dinero */
export class Dinero {
  public readonly valor: number;
  constructor(valor: number) {
    if (valor < 0 || Number.isNaN(valor)) {
      throw new Error('El monto monetario no puede ser negativo.');
    }
    this.valor = Math.round(valor * 100) / 100;
  }
}

/** Entidad Interna del Agregado: Puja */
export class Puja {
  constructor(
    public readonly id: string,
    public readonly postorId: string,
    public readonly monto: Dinero,
    public readonly retencionGarantiaId: string,
    public readonly origen: OrigenPuja,
    public readonly fechaRegistro: Date
  ) {}
}

/** Politica de Dominio: Extension Anti-Francotirador (Anti-Sniping) */
export class PoliticaExtensionAntiFrancotirador {
  constructor(
    private readonly ventanaSegundos: number = 30,
    private readonly extensionSegundos: number = 30
  ) {}

  public evaluarNuevaFechaCierre(fechaCierreActual: Date, instantePuja: Date): Date {
    const restanteMs = fechaCierreActual.getTime() - instantePuja.getTime();
    if (restanteMs > 0 && restanteMs <= this.ventanaSegundos * 1000) {
      return new Date(fechaCierreActual.getTime() + this.extensionSegundos * 1000);
    }
    return fechaCierreActual;
  }
}

/** Especificacion de Dominio: Vendedor no puede pujar por su propio bien */
export class EspecificacionPostorDistintoAVendedor {
  public esSatisfechaPor(vendedorId: string, postorId: string): boolean {
    return vendedorId !== postorId;
  }
}

/** Raiz de Agregado: Subasta */
export class Subasta {
  private readonly pujas: Puja[] = [];

  constructor(
    public readonly id: string,
    public readonly bienId: string,
    public readonly tituloBien: string,
    public readonly vendedorId: string,
    public readonly precioBase: Dinero,
    public readonly precioReserva: Dinero,
    public readonly incrementoMinimo: Dinero,
    private fechaCierre: Date,
    private estado: EstadoSubasta = 'ACTIVA'
  ) {}

  public obtenerEstado(): EstadoSubasta {
    return this.estado;
  }

  public obtenerFechaCierre(): Date {
    return this.fechaCierre;
  }

  public obtenerPujaLider(): Puja | null {
    return this.pujas.length > 0 ? this.pujas[this.pujas.length - 1] : null;
  }

  public obtenerHistorialPujas(): ReadonlyArray<Puja> {
    return [...this.pujas];
  }

  public registrarPuja(
    nuevaPuja: Puja,
    politicaExtension = new PoliticaExtensionAntiFrancotirador(),
    especificacionVendedor = new EspecificacionPostorDistintoAVendedor()
  ): { postorAnterior: Puja | null } {
    if (this.estado !== 'ACTIVA' || nuevaPuja.fechaRegistro >= this.fechaCierre) {
      throw new SubastaNoActivaExcepcion(this.estado);
    }
    if (!especificacionVendedor.esSatisfechaPor(this.vendedorId, nuevaPuja.postorId)) {
      throw new AutopujaVendedorProhibidaExcepcion();
    }

    const liderActual = this.obtenerPujaLider();
    const minimoRequerido = liderActual
      ? liderActual.monto.valor + this.incrementoMinimo.valor
      : this.precioBase.valor;

    if (nuevaPuja.monto.valor < minimoRequerido) {
      throw new PujaInferiorAlIncrementoMinimoExcepcion(minimoRequerido);
    }

    this.pujas.push(nuevaPuja);
    this.fechaCierre = politicaExtension.evaluarNuevaFechaCierre(this.fechaCierre, nuevaPuja.fechaRegistro);
    return { postorAnterior: liderActual };
  }

  public congelarPorAlertaDeFraude(): void {
    if (this.estado === 'ACTIVA') {
      this.estado = 'CONGELADA_POR_FRAUDE';
    }
  }

  // TODO [Integrante 1]: Implementar metodo `cerrarYAdjudicar()` validando `precioReserva`
  // y generando el Evento de Dominio `SubastaCerradaAdjudicada`.
}
