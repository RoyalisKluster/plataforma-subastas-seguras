export type RolUsuario = 'COMPRADOR' | 'VENDEDOR' | 'AMBOS';

export interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
  rol: RolUsuario;
}

export const EVENTO_SESION_ACTUALIZADA = 'sesion-actualizada';

export function leerUsuarioSesion(): UsuarioSesion | null {
  const guardado = sessionStorage.getItem('usuario');
  if (!guardado) return null;

  try {
    const usuario: unknown = JSON.parse(guardado);
    if (
      typeof usuario === 'object' &&
      usuario !== null &&
      'id' in usuario &&
      'nombre' in usuario &&
      'correo' in usuario &&
      'rol' in usuario &&
      typeof usuario.id === 'string' &&
      typeof usuario.nombre === 'string' &&
      typeof usuario.correo === 'string' &&
      (usuario.rol === 'COMPRADOR' || usuario.rol === 'VENDEDOR' || usuario.rol === 'AMBOS')
    ) {
      return {
        id: usuario.id,
        nombre: usuario.nombre,
        correo: usuario.correo,
        rol: usuario.rol
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function notificarSesionActualizada(): void {
  window.dispatchEvent(new Event(EVENTO_SESION_ACTUALIZADA));
}

export function puedeComprar(usuario: UsuarioSesion | null): boolean {
  return usuario?.rol === 'COMPRADOR' || usuario?.rol === 'AMBOS';
}

export function puedeVender(usuario: UsuarioSesion | null): boolean {
  return usuario?.rol === 'VENDEDOR' || usuario?.rol === 'AMBOS';
}
