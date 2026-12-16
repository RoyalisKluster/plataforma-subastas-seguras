import { ConflictException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { BienSubastable, CondicionBien, CorreoElectronico, EstadoBien, RolUsuario, Usuario, ValorTasacion } from '../../dominio/entidades/bien-subastable';
import { RepositorioBienesPuerto, TOKEN_REPOSITORIO_BIENES } from '../../dominio/puertos/repositorio-bienes.puerto';
import { RepositorioUsuariosPuerto, TOKEN_REPOSITORIO_USUARIOS } from '../../dominio/puertos/repositorio-usuarios.puerto';
import { ServicioAutenticacion } from './servicio-autenticacion';

export interface ComandoRegistrarBien {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  condicion: CondicionBien;
  tasacionBase: number;
  propietarioId: string;
}

/**
 * Caso de Uso (Capa de Aplicacion): Orquesta la creacion y consulta de bienes del catalogo.
 */
export interface ComandoRegistrarUsuario {
  nombre: string;
  correo: string;
  contrasena: string;
  rol: RolUsuario;
}

@Injectable()
export class ServicioAplicacionCatalogo {
  constructor(
    @Inject(TOKEN_REPOSITORIO_BIENES)
    private readonly repositorioBienes: RepositorioBienesPuerto,
    @Inject(TOKEN_REPOSITORIO_USUARIOS)
    private readonly repositorioUsuarios: RepositorioUsuariosPuerto,
    private readonly autenticacion: ServicioAutenticacion
  ) {}

  async registrarBien(comando: ComandoRegistrarBien): Promise<BienSubastable> {
    const tasacion = new ValorTasacion(comando.tasacionBase);
    const nuevoBien = new BienSubastable(
      comando.id,
      comando.titulo,
      comando.descripcion,
      comando.categoria,
      comando.condicion,
      tasacion,
      comando.propietarioId
    );
    await this.repositorioBienes.guardar(nuevoBien);
    return nuevoBien;
  }

  async listarBienes(): Promise<BienSubastable[]> {
    return this.repositorioBienes.listarTodos();
  }

  async obtenerBienPorId(id: string): Promise<BienSubastable> {
    const bien = await this.repositorioBienes.obtenerPorId(id);
    if (!bien) throw new NotFoundException('No existe el bien solicitado.');
    return bien;
  }

  async cambiarEstadoBien(id: string, estado: EstadoBien): Promise<EstadoBien> {
    const bien = await this.obtenerBienPorId(id);
    if (bien.obtenerEstado() === 'ADJUDICADO' && estado !== 'ADJUDICADO') {
      throw new ConflictException('Un bien adjudicado no puede regresar a otro estado.');
    }
    if (estado === 'EN_SUBASTA') {
      if (bien.obtenerEstado() !== 'DISPONIBLE') {
        throw new ConflictException('El bien no se encuentra disponible para reservarse.');
      }
      if (!(await this.repositorioBienes.reservarParaSubasta(id))) {
        throw new ConflictException('El bien ya fue reservado para otra subasta.');
      }
      return 'EN_SUBASTA';
    }
    if (estado === 'ADJUDICADO') bien.marcarComoAdjudicado();
    else bien.liberarReserva();
    await this.repositorioBienes.guardar(bien);
    return bien.obtenerEstado();
  }

  async registrarUsuario(comando: ComandoRegistrarUsuario): Promise<{ usuario: Usuario; token: string }> {
    const correo = new CorreoElectronico(comando.correo);
    if (await this.repositorioUsuarios.obtenerPorCorreo(correo.valor)) {
      throw new ConflictException('Ya existe una cuenta con ese correo electronico.');
    }
    const usuario = new Usuario(
      `usr-${randomUUID()}`,
      comando.nombre.trim(),
      correo,
      await this.autenticacion.generarHashContrasena(comando.contrasena),
      comando.rol
    );
    await this.repositorioUsuarios.guardar(usuario);
    return { usuario, token: this.autenticacion.emitirToken(usuario) };
  }

  async autenticarUsuarioJwt(correoIngresado: string, contrasena: string): Promise<{ usuario: Usuario; token: string }> {
    const correo = new CorreoElectronico(correoIngresado);
    const usuario = await this.repositorioUsuarios.obtenerPorCorreo(correo.valor);
    if (!usuario || !(await this.autenticacion.verificarContrasena(contrasena, usuario.contrasenaHash))) {
      throw new UnauthorizedException('Correo electronico o contrasena incorrectos.');
    }
    return { usuario, token: this.autenticacion.emitirToken(usuario) };
  }
}
