import { Injectable, OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { Usuario } from '../../dominio/entidades/bien-subastable';

export interface TokenUsuario {
  usuarioId: string;
  correo: string;
  rol: string;
}

@Injectable()
export class ServicioAutenticacion implements OnModuleInit {
  onModuleInit(): void {
    jwt.sign({}, this.obtenerSecreto(), {
      expiresIn: (process.env.JWT_EXPIRACION || '8h') as jwt.SignOptions['expiresIn']
    });
  }

  private obtenerSecreto(): string {
    const secreto = process.env.JWT_SECRETO;
    if (!secreto || secreto.length < 32) {
      throw new Error('JWT_SECRETO debe estar configurado con al menos 32 caracteres.');
    }
    return secreto;
  }

  async generarHashContrasena(contrasena: string): Promise<string> {
    return bcrypt.hash(contrasena, 12);
  }

  async verificarContrasena(contrasena: string, hash: string): Promise<boolean> {
    return bcrypt.compare(contrasena, hash);
  }

  emitirToken(usuario: Usuario): string {
    const expiracion = (process.env.JWT_EXPIRACION || '8h') as jwt.SignOptions['expiresIn'];
    return jwt.sign(
      { correo: usuario.correo.valor, rol: usuario.rol },
      this.obtenerSecreto(),
      { subject: usuario.id, expiresIn: expiracion }
    );
  }

  validarToken(token: string): TokenUsuario {
    const carga = jwt.verify(token, this.obtenerSecreto());
    if (typeof carga === 'string' || typeof carga.sub !== 'string' ||
        typeof carga.correo !== 'string' || typeof carga.rol !== 'string') {
      throw new Error('El token JWT no contiene las credenciales requeridas.');
    }
    return { usuarioId: carga.sub, correo: carga.correo, rol: carga.rol };
  }
}
