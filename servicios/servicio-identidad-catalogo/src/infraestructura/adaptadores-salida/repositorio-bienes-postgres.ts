import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { BienSubastable, CondicionBien, EstadoBien, ValorTasacion } from '../../dominio/entidades/bien-subastable';
import { RepositorioBienesPuerto } from '../../dominio/puertos/repositorio-bienes.puerto';

@Injectable()
export class RepositorioBienesPostgres implements RepositorioBienesPuerto, OnApplicationBootstrap, OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    const connectionString = process.env.BD_CATALOGO_URL;
    if (!connectionString) {
      throw new Error('La variable BD_CATALOGO_URL es obligatoria.');
    }
    this.pool = new Pool({ connectionString });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS bienes (
        id TEXT PRIMARY KEY,
        titulo TEXT NOT NULL,
        descripcion TEXT NOT NULL,
        categoria TEXT NOT NULL,
        condicion TEXT NOT NULL,
        tasacion_base NUMERIC(12, 2) NOT NULL,
        propietario_id TEXT NOT NULL,
        estado TEXT NOT NULL DEFAULT 'DISPONIBLE'
      )
    `);
    await this.pool.query(
      `INSERT INTO bienes (id, titulo, descripcion, categoria, condicion, tasacion_base, propietario_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [
        'bien-demo-01',
        'Reloj Mecanico Suizo Edicion Coleccionista',
        'Reloj automatico con certificado de origen y caja original.',
        'Coleccionables',
        'COLECCION',
        450,
        'usr-vendedor-01'
      ]
    );
  }

  async guardar(bien: BienSubastable): Promise<void> {
    await this.pool.query(
      `INSERT INTO bienes (id, titulo, descripcion, categoria, condicion, tasacion_base, propietario_id, estado)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET titulo = EXCLUDED.titulo, descripcion = EXCLUDED.descripcion,
         categoria = EXCLUDED.categoria, condicion = EXCLUDED.condicion, tasacion_base = EXCLUDED.tasacion_base,
         propietario_id = EXCLUDED.propietario_id, estado = EXCLUDED.estado`,
      [
        bien.id, bien.titulo, bien.descripcion, bien.categoria, bien.condicion,
        bien.tasacionBase.monto, bien.propietarioId, bien.obtenerEstado()
      ]
    );
  }

  async obtenerPorId(id: string): Promise<BienSubastable | null> {
    const resultado = await this.pool.query('SELECT * FROM bienes WHERE id = $1', [id]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async listarTodos(): Promise<BienSubastable[]> {
    const resultado = await this.pool.query('SELECT * FROM bienes ORDER BY id');
    return resultado.rows.map((fila) => this.hidratar(fila));
  }

  async reservarParaSubasta(id: string): Promise<boolean> {
    const resultado = await this.pool.query(
      `UPDATE bienes SET estado = 'EN_SUBASTA' WHERE id = $1 AND estado = 'DISPONIBLE'`,
      [id]
    );
    return resultado.rowCount === 1;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private hidratar(fila: {
    id: string;
    titulo: string;
    descripcion: string;
    categoria: string;
    condicion: CondicionBien;
    tasacion_base: string;
    propietario_id: string;
    estado: EstadoBien;
  }): BienSubastable {
    return new BienSubastable(
      fila.id,
      fila.titulo,
      fila.descripcion,
      fila.categoria,
      fila.condicion,
      new ValorTasacion(Number(fila.tasacion_base)),
      fila.propietario_id,
      fila.estado
    );
  }
}
