import { Injectable } from '@nestjs/common';
import { BienSubastable, ValorTasacion } from '../../../dominio/entidades/bien-subastable';
import { RepositorioBienesPuerto } from '../../../dominio/puertos/repositorio-bienes.puerto';

/**
 * Adaptador Secundario Base (Infraestructura):
 * Implementacion inicial en memoria con semilla de ejemplo para el Proyecto Base.
 * TODO [Integrante 1]: Crear `RepositorioBienesPostgres` conectado a `BD_CATALOGO_URL`
 * e intercambiarlo en el modulo de NestJS sin modificar el dominio ni los casos de uso.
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

  async obtenerPorId(id: string): Promise<BienSubastable | null> {
    return this.coleccion.get(id) || null;
  }

  async listarTodos(): Promise<BienSubastable[]> {
    return Array.from(this.coleccion.values());
  }
}
