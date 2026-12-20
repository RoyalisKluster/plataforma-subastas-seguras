import { BienSubastable } from '../entidades/bien-subastable';

/**
 * Puerto Secundario (Salida): Repositorio de Bienes en el Dominio.
 * La infraestructura (PostgreSQL o Memoria) debe implementar este contrato.
 */
export interface RepositorioBienesPuerto {
  guardar(bien: BienSubastable): Promise<void>;
  reservarParaSubasta(id: string): Promise<boolean>;
  obtenerPorId(id: string): Promise<BienSubastable | null>;
  listarTodos(): Promise<BienSubastable[]>;
}

export const TOKEN_REPOSITORIO_BIENES = 'REPOSITORIO_BIENES_PUERTO';
