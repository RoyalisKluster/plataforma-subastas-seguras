import { randomUUID } from 'crypto';
import { BadRequestException, Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ComandoRegistrarBien, ComandoRegistrarUsuario, ServicioAplicacionCatalogo } from '../../aplicacion/casos-uso/servicio-aplicacion-catalogo';
import { EstadoBien, RolUsuario } from '../../dominio/entidades/bien-subastable';

/**
 * Adaptador Primario (Entrada HTTP REST): Controlador de Salud y Bienes.
 */
@Controller()
export class ControladorCatalogo {
  constructor(private readonly servicioCatalogo: ServicioAplicacionCatalogo) {}

  @Get('salud')
  verificarSalud() {
    return {
      servicio: 'servicio-identidad-catalogo',
      tecnologia: 'TypeScript + NestJS',
      estado: 'ACTIVO'
    };
  }

  @Get('api/v1/bienes')
  async listarBienes() {
    const bienes = await this.servicioCatalogo.listarBienes();
    return bienes.map((b) => ({
      id: b.id,
      titulo: b.titulo,
      descripcion: b.descripcion,
      categoria: b.categoria,
      condicion: b.condicion,
      tasacionBase: b.tasacionBase.monto,
      propietarioId: b.propietarioId,
      estado: b.obtenerEstado()
    }));
  }

  @Get('api/v1/bienes/:id')
  async obtenerBien(@Param('id') id: string) {
    const bien = await this.servicioCatalogo.obtenerBienPorId(id);
    return this.resumenBien(bien);
  }

  @Post('api/v1/bienes')
  async crearBien(@Body() cuerpo: Omit<ComandoRegistrarBien, 'id'>) {
    if (!cuerpo || !cuerpo.titulo?.trim() || !cuerpo.descripcion?.trim() || !cuerpo.categoria?.trim() || !cuerpo.propietarioId ||
        !Number.isFinite(cuerpo.tasacionBase) || cuerpo.tasacionBase <= 0 ||
        !['NUEVO', 'SEMINUEVO', 'COLECCION'].includes(cuerpo.condicion)) {
      throw new BadRequestException('Los datos del bien son invalidos.');
    }
    const idGenerado = `bien-${randomUUID()}`;
    const bien = await this.servicioCatalogo.registrarBien({ ...cuerpo, id: idGenerado });
    return {
      id: bien.id,
      titulo: bien.titulo,
      estado: bien.obtenerEstado()
    };
  }

  @Patch('api/v1/bienes/:id/estado')
  async cambiarEstado(@Param('id') id: string, @Body() cuerpo: { estado: EstadoBien }) {
    if (!['DISPONIBLE', 'EN_SUBASTA', 'ADJUDICADO'].includes(cuerpo?.estado)) {
      throw new BadRequestException('El estado del bien no es valido.');
    }
    const estado = await this.servicioCatalogo.cambiarEstadoBien(id, cuerpo.estado);
    return { id, estado };
  }

  private resumenBien(bien: Awaited<ReturnType<ServicioAplicacionCatalogo['obtenerBienPorId']>>) {
    return {
      id: bien.id,
      titulo: bien.titulo,
      descripcion: bien.descripcion,
      categoria: bien.categoria,
      condicion: bien.condicion,
      tasacionBase: bien.tasacionBase.monto,
      propietarioId: bien.propietarioId,
      estado: bien.obtenerEstado()
    };
  }
}

@Controller('api/v1/autenticacion')
export class ControladorAutenticacion {
  constructor(private readonly servicioCatalogo: ServicioAplicacionCatalogo) {}

  @Post('registro')
  async registrar(@Body() cuerpo: ComandoRegistrarUsuario) {
    if (!cuerpo?.nombre?.trim() || !cuerpo.correo || !cuerpo.contrasena || cuerpo.contrasena.length < 8 ||
        !this.correoValido(cuerpo.correo) ||
        !(['COMPRADOR', 'VENDEDOR', 'AMBOS'] as RolUsuario[]).includes(cuerpo.rol)) {
      throw new BadRequestException('Nombre, correo, rol valido y contrasena de al menos 8 caracteres son obligatorios.');
    }
    const resultado = await this.servicioCatalogo.registrarUsuario(cuerpo);
    return {
      token: resultado.token,
      usuario: {
        id: resultado.usuario.id,
        nombre: resultado.usuario.nombre,
        correo: resultado.usuario.correo.valor,
        rol: resultado.usuario.rol
      }
    };
  }

  @Post('ingreso')
  async ingresar(@Body() cuerpo: { correo: string; contrasena: string }) {
    if (!cuerpo?.correo || !this.correoValido(cuerpo.correo) || !cuerpo.contrasena) {
      throw new BadRequestException('Correo electronico y contrasena son obligatorios.');
    }
    const resultado = await this.servicioCatalogo.autenticarUsuarioJwt(cuerpo.correo, cuerpo.contrasena);
    return {
      token: resultado.token,
      usuario: {
        id: resultado.usuario.id,
        nombre: resultado.usuario.nombre,
        correo: resultado.usuario.correo.valor,
        rol: resultado.usuario.rol
      }
    };
  }

  private correoValido(correo: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim());
  }
}
