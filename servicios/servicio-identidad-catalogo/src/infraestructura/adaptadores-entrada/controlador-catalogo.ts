import { Body, Controller, Get, Post } from '@nestjs/common';
import { ServicioAplicacionCatalogo, ComandoRegistrarBien } from '../../../aplicacion/casos-uso/servicio-aplicacion-catalogo';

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

  @Post('api/v1/bienes')
  async crearBien(@Body() cuerpo: Omit<ComandoRegistrarBien, 'id'>) {
    const idGenerado = `bien-${Date.now()}`;
    const bien = await this.servicioCatalogo.registrarBien({ id: idGenerado, ...cuerpo });
    return {
      id: bien.id,
      titulo: bien.titulo,
      estado: bien.obtenerEstado()
    };
  }

  // TODO [Integrante 1]: Agregar ControladorAutenticacion (`/api/v1/autenticacion/registro` e `/ingreso`)
  // y endpoints `GET /api/v1/bienes/:id` y `PATCH /api/v1/bienes/:id/estado`.
}
