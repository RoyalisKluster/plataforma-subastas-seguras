import { Subasta } from '../agregados/subasta';

/** Puerto de Salida: Persistencia del Agregado Subasta */
export interface RepositorioSubastasPuerto {
  guardar(subasta: Subasta): Promise<void>;
  obtenerPorId(id: string): Promise<Subasta | null>;
  listarTodas(): Promise<Subasta[]>;
}

/** Puerto de Salida: Coordinacion Saga Sincrona con servicio-billetera-garantia */
export interface CustodiaGarantiaPuerto {
  solicitarRetencionGarantia(parametros: {
    usuarioId: string;
    subastaId: string;
    montoPuja: number;
    referenciaTransaccion: string;
  }): Promise<{ retencionId: string; montoRetenido: number }>;

  compensarRetencionGarantia(retencionId: string, motivo: string): Promise<void>;
}

/** Puerto de Salida: Publicacion de Eventos de Dominio en RabbitMQ */
export interface PublicadorEventosSubastaPuerto {
  publicarEvento(tipoEvento: string, datos: Record<string, unknown>): Promise<void>;
}

export interface BloqueoConcurrenciaPuerto {
  ejecutarConBloqueo<T>(subastaId: string, accion: () => Promise<T>): Promise<T>;
}

export interface CatalogoBienesPuerto {
  obtenerPropietarioBien(bienId: string): Promise<string>;
  reservarBien(bienId: string): Promise<void>;
  liberarBien(bienId: string): Promise<void>;
}
