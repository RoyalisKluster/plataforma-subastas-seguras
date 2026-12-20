import { Injectable } from '@nestjs/common';
import { BienSubastable, ValorTasacion } from '../../dominio/entidades/bien-subastable';
import { RepositorioBienesPuerto } from '../../dominio/puertos/repositorio-bienes.puerto';

/**
 * Adaptador en memoria conservado para pruebas locales; el servicio usa PostgreSQL.
 */
@Injectable()
export class RepositorioBienesMemoria implements RepositorioBienesPuerto {
  private readonly coleccion = new Map<string, BienSubastable>();

  constructor() {
    const semilla = new BienSubastable(
      'bien-demo-01',
      'Reloj Mecanico Suizo Edicion Coleccionista',
      'Reloj automatico con certificado de origen y caja original.',
      'Coleccionables',
      'COLECCION',
      new ValorTasacion(450.0),
      'usr-vendedor-01'
    );
    this.coleccion.set(semilla.id, semilla);
  }

  async guardar(bien: BienSubastable): Promise<void> {
    this.coleccion.set(bien.id, bien);
  }

  async reservarParaSubasta(id: string): Promise<boolean> {
    const bien = this.coleccion.get(id);
    if (!bien || bien.obtenerEstado() !== 'DISPONIBLE') return false;
    bien.reservarParaSubasta();
    return true;
  }

  async obtenerPorId(id: string): Promise<BienSubastable | null> {
    return this.coleccion.get(id) || null;
  }

  async listarTodos(): Promise<BienSubastable[]> {
    return Array.from(this.coleccion.values());
  }
}
