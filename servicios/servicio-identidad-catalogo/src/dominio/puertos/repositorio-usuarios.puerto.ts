import { Usuario } from '../entidades/bien-subastable';

export interface RepositorioUsuariosPuerto {
  guardar(usuario: Usuario): Promise<void>;
  obtenerPorCorreo(correo: string): Promise<Usuario | null>;
  obtenerPorId(id: string): Promise<Usuario | null>;
}

export const TOKEN_REPOSITORIO_USUARIOS = 'REPOSITORIO_USUARIOS_PUERTO';
