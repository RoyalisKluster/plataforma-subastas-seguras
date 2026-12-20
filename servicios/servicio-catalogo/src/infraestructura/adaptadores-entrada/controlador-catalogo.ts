import { randomUUID } from 'crypto';
import { BadRequestException, Body, Controller, Get, Headers, Param, Patch, Post } from '@nestjs/common';
import { ComandoRegistrarBien, ServicioAplicacionCatalogo } from '../../aplicacion/casos-uso/servicio-aplicacion-catalogo';
import { EstadoBien } from '../../dominio/entidades/bien-subastable';

/**
 * Adaptador Primario (Entrada HTTP REST): Controlador exclusivo de Catalogo de Bienes.
 * La autenticacion de usuarios se gestiona de forma centralizada en `puerta-enlace-api`.
 */
@Controller()
export class ControladorCatalogo {
  constructor(private readonly servicioCatalogo: ServicioAplicacionCatalogo) {}

  @Get('salud')
  verificarSalud() {
    return {
      servicio: 'servicio-catalogo',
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

  @Post('api/v1/bienes')
  async crearBien(
    @Body() cuerpo: Omit<ComandoRegistrarBien, 'id'>,
    @Headers('x-usuario-id') usuarioIdGateway?: string
  ) {
    const propietarioId = usuarioIdGateway || cuerpo?.propietarioId;
    if (
      !cuerpo ||
      !cuerpo.titulo?.trim() ||
      !cuerpo.descripcion?.trim() ||
      !cuerpo.categoria?.trim() ||
      !propietarioId ||
      !Number.isFinite(cuerpo.tasacionBase) ||
      cuerpo.tasacionBase <= 0 ||
      !['NUEVO', 'SEMINUEVO', 'COLECCION'].includes(cuerpo.condicion)
    ) {
      throw new BadRequestException('Los datos del bien son invalidos.');
    }
    const idGenerado = `bien-${randomUUID()}`;
    const bien = await this.servicioCatalogo.registrarBien({
      ...cuerpo,
      propietarioId,
      id: idGenerado
    });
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
}
