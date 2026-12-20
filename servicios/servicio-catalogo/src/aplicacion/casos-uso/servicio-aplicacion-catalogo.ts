import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { BienSubastable, CondicionBien, EstadoBien, ValorTasacion } from '../../dominio/entidades/bien-subastable';
import { RepositorioBienesPuerto, TOKEN_REPOSITORIO_BIENES } from '../../dominio/puertos/repositorio-bienes.puerto';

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
 * Caso de Uso (Capa de Aplicacion): Orquesta la creacion, consulta y cambio de estado de bienes.
 */
@Injectable()
export class ServicioAplicacionCatalogo {
  constructor(
    @Inject(TOKEN_REPOSITORIO_BIENES)
    private readonly repositorioBienes: RepositorioBienesPuerto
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
}
