import { randomUUID } from 'crypto';
import {
  Dinero,
  OrigenPuja,
  Puja,
  Subasta,
  SubastaNoActivaExcepcion
} from '../../dominio/agregados/subasta';
import {
  CustodiaGarantiaPuerto,
  BloqueoConcurrenciaPuerto,
  CatalogoBienesPuerto,
  PublicadorEventosSubastaPuerto,
  RepositorioSubastasPuerto
} from '../../dominio/puertos/puertos-subasta';

export interface ComandoCrearSubasta {
  bienId: string;
  tituloBien: string;
  vendedorId: string;
  precioBase: number;
  precioReserva: number;
  incrementoMinimo: number;
  fechaCierre: string;
}

export interface ComandoRealizarPuja {
  subastaId: string;
  postorId: string;
  monto: number;
  origen: OrigenPuja;
}

export class BienNoPropioExcepcion extends Error {
  constructor() {
    super('El bien debe pertenecer al vendedor autenticado.');
    this.name = 'BienNoPropioExcepcion';
  }
}

/**
 * Servicio de Aplicacion (Casos de Uso de Subastas y Pujas).
 * Orquesta los puertos de salida manteniendo puro el modelo de dominio.
 */
export class ServicioAplicacionSubastas {
  constructor(
    private readonly repositorioSubastas: RepositorioSubastasPuerto,
    private readonly custodiaGarantia: CustodiaGarantiaPuerto,
    private readonly publicadorEventos: PublicadorEventosSubastaPuerto,
    private readonly bloqueo: BloqueoConcurrenciaPuerto,
    private readonly catalogo: CatalogoBienesPuerto
  ) {}

  async listarSubastas(): Promise<Subasta[]> {
    return this.repositorioSubastas.listarTodas();
  }

  async obtenerSubasta(id: string): Promise<Subasta | null> {
    return this.repositorioSubastas.obtenerPorId(id);
  }

  async crearSubasta(comando: ComandoCrearSubasta): Promise<Subasta> {
    const fechaCierre = new Date(comando.fechaCierre);
    if (!Number.isFinite(fechaCierre.getTime()) || fechaCierre <= new Date()) {
      throw new Error('La fecha de cierre debe ser valida y futura.');
    }
    const subasta = new Subasta(
      `sub-${randomUUID()}`,
      comando.bienId,
      comando.tituloBien,
      comando.vendedorId,
      new Dinero(comando.precioBase),
      new Dinero(comando.precioReserva),
      new Dinero(comando.incrementoMinimo),
      fechaCierre
    );
    if (comando.precioBase <= 0 || comando.precioReserva < comando.precioBase || comando.incrementoMinimo <= 0) {
      throw new Error('Los precios de subasta son invalidos.');
    }

    if (await this.catalogo.obtenerPropietarioBien(subasta.bienId) !== comando.vendedorId) {
      throw new BienNoPropioExcepcion();
    }
    await this.catalogo.reservarBien(subasta.bienId);
    try {
      await this.repositorioSubastas.guardar(subasta);
    } catch (error) {
      try {
        await this.catalogo.liberarBien(subasta.bienId);
      } catch (errorCompensacion) {
        throw new AggregateError([error, errorCompensacion], 'Fallo la creacion y la compensacion de la subasta.');
      }
      throw error;
    }
    return subasta;
  }

  async realizarPuja(comando: ComandoRealizarPuja): Promise<Subasta> {
    if (!comando.postorId || !Number.isFinite(comando.monto) || comando.monto <= 0) {
      throw new Error('El postor y un monto de puja valido son obligatorios.');
    }
    return this.bloqueo.ejecutarConBloqueo(comando.subastaId, async () => {
      const subasta = await this.repositorioSubastas.obtenerPorId(comando.subastaId);
      if (!subasta) throw new Error(`No existe la subasta '${comando.subastaId}'.`);
      const retencion = await this.custodiaGarantia.solicitarRetencionGarantia({
        usuarioId: comando.postorId,
        subastaId: comando.subastaId,
        montoPuja: comando.monto,
        referenciaTransaccion: `puja-${randomUUID()}`
      });
      let resultado: { postorAnterior: Puja | null };
      try {
        const puja = new Puja(
          `puja-${randomUUID()}`,
          comando.postorId,
          new Dinero(comando.monto),
          retencion.retencionId,
          comando.origen,
          new Date()
        );
        resultado = subasta.registrarPuja(puja);
        await this.repositorioSubastas.guardar(subasta);
      } catch (error) {
        try {
          await this.custodiaGarantia.compensarRetencionGarantia(retencion.retencionId, 'La puja fue rechazada o no pudo guardarse.');
        } catch (errorCompensacion) {
          throw new AggregateError([error, errorCompensacion], 'Fallo la puja y tambien su compensacion de garantia.');
        }
        throw error;
      }

      const pujaLider = subasta.obtenerPujaLider()!;
      await this.publicadorEventos.publicarEvento('subasta.puja.registrada', {
        subastaId: subasta.id,
        bienId: subasta.bienId,
        vendedorId: subasta.vendedorId,
        postorId: pujaLider.postorId,
        monto: pujaLider.monto.valor,
        incrementoMinimo: subasta.incrementoMinimo.valor,
        fechaCierre: subasta.obtenerFechaCierre().toISOString(),
        origen: pujaLider.origen
      });
      if (resultado.postorAnterior) {
        await this.publicadorEventos.publicarEvento('subasta.postor.superado', {
          subastaId: subasta.id,
          postorId: resultado.postorAnterior.postorId,
          retencionId: resultado.postorAnterior.retencionGarantiaId
        });
      }
      return subasta;
    });
  }

  async procesarCongelamientoPorFraude(subastaId: string): Promise<void> {
    await this.bloqueo.ejecutarConBloqueo(subastaId, async () => {
      const subasta = await this.repositorioSubastas.obtenerPorId(subastaId);
      if (!subasta) throw new Error(`No existe la subasta '${subastaId}'.`);
      subasta.congelarPorAlertaDeFraude();
      await this.repositorioSubastas.guardar(subasta);
    });
  }

  async cerrarSubasta(subastaId: string): Promise<Subasta> {
    return this.bloqueo.ejecutarConBloqueo(subastaId, async () => {
      const subasta = await this.repositorioSubastas.obtenerPorId(subastaId);
      if (!subasta) throw new Error(`No existe la subasta '${subastaId}'.`);
      const resultado = subasta.cerrarYAdjudicar();
      await this.repositorioSubastas.guardar(subasta);
      if (resultado.eventoDominio) {
        await this.publicadorEventos.publicarEvento(
          resultado.eventoDominio.tipoEvento,
          { ...resultado.eventoDominio }
        );
      }
      return subasta;
    });
  }

  async cerrarSubastasVencidas(ahora: Date = new Date()): Promise<void> {
    const vencidas = (await this.repositorioSubastas.listarTodas()).filter((subasta) =>
      subasta.obtenerEstado() === 'ACTIVA' &&
      subasta.obtenerFechaCierre().getTime() <= ahora.getTime()
    );
    for (const subasta of vencidas) {
      try {
        await this.cerrarSubasta(subasta.id);
      } catch (error) {
        if (!(error instanceof SubastaNoActivaExcepcion)) throw error;
      }
    }
  }

  async crearSubastaBaseDemo(): Promise<void> {
    const existentes = await this.repositorioSubastas.listarTodas();
    if (existentes.length === 0) {
      const cierre = new Date(Date.now() + 60 * 60 * 1000);
      const demo = new Subasta(
        'sub-demo-01',
        'bien-demo-01',
        'Reloj Mecanico Suizo Edicion Coleccionista',
        'usr-vendedor-01',
        new Dinero(450),
        new Dinero(500),
        new Dinero(25),
        cierre
      );
      await this.repositorioSubastas.guardar(demo);
    }
  }
}
