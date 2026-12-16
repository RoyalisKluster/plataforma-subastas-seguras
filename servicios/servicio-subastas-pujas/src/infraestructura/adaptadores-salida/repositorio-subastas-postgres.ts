import { Pool } from 'pg';
import { Dinero, EstadoSubasta, OrigenPuja, Puja, Subasta } from '../../dominio/agregados/subasta';
import { RepositorioSubastasPuerto } from '../../dominio/puertos/puertos-subasta';

interface FilaSubasta {
  id: string;
  bien_id: string;
  titulo_bien: string;
  vendedor_id: string;
  precio_base: string;
  precio_reserva: string;
  incremento_minimo: string;
  fecha_cierre: Date;
  estado: EstadoSubasta;
  pujas: Array<{
    id: string;
    postorId: string;
    monto: number;
    retencionGarantiaId: string;
    origen: OrigenPuja;
    fechaRegistro: string;
  }>;
}

export class RepositorioSubastasPostgres implements RepositorioSubastasPuerto {
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.BD_SUBASTAS_URL;
    if (!connectionString) throw new Error('La variable BD_SUBASTAS_URL es obligatoria.');
    this.pool = new Pool({ connectionString });
  }

  async inicializar(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS subastas (
        id TEXT PRIMARY KEY,
        bien_id TEXT NOT NULL,
        titulo_bien TEXT NOT NULL,
        vendedor_id TEXT NOT NULL,
        precio_base NUMERIC(12, 2) NOT NULL,
        precio_reserva NUMERIC(12, 2) NOT NULL,
        incremento_minimo NUMERIC(12, 2) NOT NULL,
        fecha_cierre TIMESTAMPTZ NOT NULL,
        estado TEXT NOT NULL,
        pujas JSONB NOT NULL DEFAULT '[]'::jsonb
      )
    `);
  }

  async guardar(subasta: Subasta): Promise<void> {
    const pujas = subasta.obtenerHistorialPujas().map((puja) => ({
      id: puja.id,
      postorId: puja.postorId,
      monto: puja.monto.valor,
      retencionGarantiaId: puja.retencionGarantiaId,
      origen: puja.origen,
      fechaRegistro: puja.fechaRegistro.toISOString()
    }));
    await this.pool.query(
      `INSERT INTO subastas (id, bien_id, titulo_bien, vendedor_id, precio_base, precio_reserva,
          incremento_minimo, fecha_cierre, estado, pujas)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
       ON CONFLICT (id) DO UPDATE SET fecha_cierre = EXCLUDED.fecha_cierre, estado = EXCLUDED.estado,
         pujas = EXCLUDED.pujas`,
      [
        subasta.id, subasta.bienId, subasta.tituloBien, subasta.vendedorId,
        subasta.precioBase.valor, subasta.precioReserva.valor, subasta.incrementoMinimo.valor,
        subasta.obtenerFechaCierre(), subasta.obtenerEstado(), JSON.stringify(pujas)
      ]
    );
  }

  async obtenerPorId(id: string): Promise<Subasta | null> {
    const resultado = await this.pool.query<FilaSubasta>('SELECT * FROM subastas WHERE id = $1', [id]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async listarTodas(): Promise<Subasta[]> {
    const resultado = await this.pool.query<FilaSubasta>('SELECT * FROM subastas ORDER BY fecha_cierre');
    return resultado.rows.map((fila) => this.hidratar(fila));
  }

  async cerrar(): Promise<void> {
    await this.pool.end();
  }

  private hidratar(fila: FilaSubasta): Subasta {
    const pujas = (fila.pujas || []).map((puja) => new Puja(
      puja.id,
      puja.postorId,
      new Dinero(Number(puja.monto)),
      puja.retencionGarantiaId,
      puja.origen,
      new Date(puja.fechaRegistro)
    ));
    return new Subasta(
      fila.id,
      fila.bien_id,
      fila.titulo_bien,
      fila.vendedor_id,
      new Dinero(Number(fila.precio_base)),
      new Dinero(Number(fila.precio_reserva)),
      new Dinero(Number(fila.incremento_minimo)),
      new Date(fila.fecha_cierre),
      fila.estado,
      pujas
    );
  }
}
