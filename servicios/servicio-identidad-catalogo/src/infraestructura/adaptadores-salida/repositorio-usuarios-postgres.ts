import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { CorreoElectronico, RolUsuario, Usuario } from '../../dominio/entidades/bien-subastable';
import { RepositorioUsuariosPuerto } from '../../dominio/puertos/repositorio-usuarios.puerto';

@Injectable()
export class RepositorioUsuariosPostgres implements RepositorioUsuariosPuerto, OnApplicationBootstrap, OnModuleDestroy {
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
      CREATE TABLE IF NOT EXISTS usuarios (
        id TEXT PRIMARY KEY,
        nombre TEXT NOT NULL,
        correo TEXT NOT NULL UNIQUE,
        contrasena_hash TEXT NOT NULL,
        rol TEXT NOT NULL,
        vendedor_verificado BOOLEAN NOT NULL DEFAULT FALSE
      )
    `);
  }

  async guardar(usuario: Usuario): Promise<void> {
    await this.pool.query(
      `INSERT INTO usuarios (id, nombre, correo, contrasena_hash, rol, vendedor_verificado)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [usuario.id, usuario.nombre, usuario.correo.valor, usuario.contrasenaHash, usuario.rol, usuario.vendedorVerificado]
    );
  }

  async obtenerPorCorreo(correo: string): Promise<Usuario | null> {
    const resultado = await this.pool.query('SELECT * FROM usuarios WHERE correo = $1', [correo.toLowerCase()]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async obtenerPorId(id: string): Promise<Usuario | null> {
    const resultado = await this.pool.query('SELECT * FROM usuarios WHERE id = $1', [id]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  private hidratar(fila: {
    id: string;
    nombre: string;
    correo: string;
    contrasena_hash: string;
    rol: RolUsuario;
    vendedor_verificado: boolean;
  }): Usuario {
    return new Usuario(
      fila.id,
      fila.nombre,
      new CorreoElectronico(fila.correo),
      fila.contrasena_hash,
      fila.rol,
      fila.vendedor_verificado
    );
  }
}
