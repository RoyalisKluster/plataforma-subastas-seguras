import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Pool } from 'pg';

export type RolUsuario = 'COMPRADOR' | 'VENDEDOR' | 'AMBOS';

export interface UsuarioAuth {
  id: string;
  nombre: string;
  correo: string;
  contrasenaHash: string;
  rol: RolUsuario;
  vendedorVerificado: boolean;
}

export interface RepositorioUsuariosGateway {
  inicializar(): Promise<void>;
  guardar(usuario: UsuarioAuth): Promise<void>;
  obtenerPorCorreo(correo: string): Promise<UsuarioAuth | null>;
  obtenerPorId(id: string): Promise<UsuarioAuth | null>;
  cerrar(): Promise<void>;
}

export class ConflictoAutenticacionError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ConflictoAutenticacionError';
  }
}

export class CredencialesInvalidasError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'CredencialesInvalidasError';
  }
}

export class ValidacionAutenticacionError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ValidacionAutenticacionError';
  }
}

export function normalizarCorreo(correo: string): string {
  const normalizado = correo.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizado)) {
    throw new ValidacionAutenticacionError(`El correo electronico '${correo}' no tiene un formato valido.`);
  }
  return normalizado;
}

export class RepositorioUsuariosPostgresGateway implements RepositorioUsuariosGateway {
  private readonly pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async inicializar(): Promise<void> {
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

  async guardar(usuario: UsuarioAuth): Promise<void> {
    await this.pool.query(
      `INSERT INTO usuarios (id, nombre, correo, contrasena_hash, rol, vendedor_verificado)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [usuario.id, usuario.nombre, usuario.correo, usuario.contrasenaHash, usuario.rol, usuario.vendedorVerificado]
    );
  }

  async obtenerPorCorreo(correo: string): Promise<UsuarioAuth | null> {
    const resultado = await this.pool.query('SELECT * FROM usuarios WHERE correo = $1', [correo.toLowerCase()]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async obtenerPorId(id: string): Promise<UsuarioAuth | null> {
    const resultado = await this.pool.query('SELECT * FROM usuarios WHERE id = $1', [id]);
    return resultado.rows[0] ? this.hidratar(resultado.rows[0]) : null;
  }

  async cerrar(): Promise<void> {
    await this.pool.end();
  }

  private hidratar(fila: {
    id: string;
    nombre: string;
    correo: string;
    contrasena_hash: string;
    rol: RolUsuario;
    vendedor_verificado: boolean;
  }): UsuarioAuth {
    return {
      id: fila.id,
      nombre: fila.nombre,
      correo: fila.correo,
      contrasenaHash: fila.contrasena_hash,
      rol: fila.rol,
      vendedorVerificado: fila.vendedor_verificado
    };
  }
}

export class RepositorioUsuariosMemoriaGateway implements RepositorioUsuariosGateway {
  private readonly usuarios = new Map<string, UsuarioAuth>();

  async inicializar(): Promise<void> {}

  async guardar(usuario: UsuarioAuth): Promise<void> {
    this.usuarios.set(usuario.id, usuario);
  }

  async obtenerPorCorreo(correo: string): Promise<UsuarioAuth | null> {
    const buscado = correo.toLowerCase();
    for (const usuario of this.usuarios.values()) {
      if (usuario.correo === buscado) return usuario;
    }
    return null;
  }

  async obtenerPorId(id: string): Promise<UsuarioAuth | null> {
    return this.usuarios.get(id) ?? null;
  }

  async cerrar(): Promise<void> {}
}

/**
 * Servicio centralizado de Autenticacion dentro de la Puerta de Enlace API.
 * Centraliza registro, inicio de sesion, hashing bcrypt y emision de JWT.
 */
export class ServicioAutenticacionGateway {
  constructor(
    private readonly repositorio: RepositorioUsuariosGateway,
    private readonly proveedorSecreto: () => string,
    private readonly expiracion: string = process.env.JWT_EXPIRACION || '8h'
  ) {}

  async registrarUsuario(entrada: {
    nombre: string;
    correo: string;
    contrasena: string;
    rol: RolUsuario;
  }): Promise<{ token: string; usuario: Omit<UsuarioAuth, 'contrasenaHash' | 'vendedorVerificado'> }> {
    const nombreLimpio = entrada.nombre?.trim();
    if (!nombreLimpio || !entrada.contrasena || entrada.contrasena.length < 8) {
      throw new ValidacionAutenticacionError(
        'Nombre y contrasena de al menos 8 caracteres son obligatorios.'
      );
    }
    if (!(['COMPRADOR', 'VENDEDOR', 'AMBOS'] as RolUsuario[]).includes(entrada.rol)) {
      throw new ValidacionAutenticacionError('El rol de usuario debe ser COMPRADOR, VENDEDOR o AMBOS.');
    }

    const correo = normalizarCorreo(entrada.correo || '');
    if (await this.repositorio.obtenerPorCorreo(correo)) {
      throw new ConflictoAutenticacionError('Ya existe una cuenta con ese correo electronico.');
    }

    const contrasenaHash = await bcrypt.hash(entrada.contrasena, 12);
    const usuario: UsuarioAuth = {
      id: `usr-${randomUUID()}`,
      nombre: nombreLimpio,
      correo,
      contrasenaHash,
      rol: entrada.rol,
      vendedorVerificado: false
    };
    await this.repositorio.guardar(usuario);

    return {
      token: this.emitirToken(usuario),
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol
      }
    };
  }

  async iniciarSesion(entrada: {
    correo: string;
    contrasena: string;
  }): Promise<{ token: string; usuario: Omit<UsuarioAuth, 'contrasenaHash' | 'vendedorVerificado'> }> {
    if (!entrada.correo || !entrada.contrasena) {
      throw new ValidacionAutenticacionError('Correo electronico y contrasena son obligatorios.');
    }
    const correo = normalizarCorreo(entrada.correo);
    const usuario = await this.repositorio.obtenerPorCorreo(correo);
    if (!usuario || !(await bcrypt.compare(entrada.contrasena, usuario.contrasenaHash))) {
      throw new CredencialesInvalidasError('Correo electronico o contrasena incorrectos.');
    }
    return {
      token: this.emitirToken(usuario),
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol
      }
    };
  }

  private emitirToken(usuario: UsuarioAuth): string {
    return jwt.sign(
      { correo: usuario.correo, rol: usuario.rol },
      this.proveedorSecreto(),
      {
        subject: usuario.id,
        expiresIn: this.expiracion as jwt.SignOptions['expiresIn']
      }
    );
  }
}
