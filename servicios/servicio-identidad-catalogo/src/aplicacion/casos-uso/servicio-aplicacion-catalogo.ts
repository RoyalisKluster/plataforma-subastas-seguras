import { Inject, Injectable } from '@nestjs/common';
import { BienSubastable, CondicionBien, ValorTasacion } from '../../dominio/entidades/bien-subastable';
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
 * Caso de Uso (Capa de Aplicacion): Orquesta la creacion y consulta de bienes del catalogo.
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

  // TODO [Integrante 1]: Implementar casos de uso `registrarUsuario`, `autenticarUsuarioJwt`,
  // `obtenerBienPorId` y `cambiarEstadoBien` (consumiendo tambien el evento `subasta.cerrada.adjudicada`).
}
