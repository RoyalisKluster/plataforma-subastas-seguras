import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface CredencialesJwt {
  usuarioId: string;
  correo: string;
  rol: string;
}

export function obtenerSecretoJwt(): string {
  const secreto = process.env.JWT_SECRETO;
  if (!secreto || secreto.length < 32) {
    throw new Error('JWT_SECRETO debe estar configurado con al menos 32 caracteres.');
  }
  return secreto;
}

export function extraerYValidarTokenJwt(
  encabezadoAutorizacion: string | undefined,
  secreto: string
): CredencialesJwt {
  if (!encabezadoAutorizacion || !encabezadoAutorizacion.startsWith('Bearer ')) {
    throw new Error('Se requiere encabezado Authorization con formato Bearer <token>.');
  }
  const token = encabezadoAutorizacion.slice('Bearer '.length).trim();
  if (!token) {
    throw new Error('El token JWT esta vacio.');
  }
  const carga = jwt.verify(token, secreto);
  if (
    typeof carga === 'string' ||
    typeof carga.sub !== 'string' ||
    typeof carga.correo !== 'string' ||
    typeof carga.rol !== 'string'
  ) {
    throw new Error('El token JWT no contiene las credenciales requeridas.');
  }
  return {
    usuarioId: carga.sub,
    correo: carga.correo,
    rol: carga.rol
  };
}

/**
 * Determina si una solicitud entrante es de acceso publico sin requerir sesion JWT.
 */
export function esRutaPublica(metodo: string, rutaOriginal: string): boolean {
  const verbo = metodo.toUpperCase();
  const ruta = rutaOriginal.split('?')[0];

  if (verbo === 'OPTIONS') {
    return true;
  }
  if (verbo === 'GET' && ruta === '/salud') {
    return true;
  }
  if (
    verbo === 'POST' &&
    (ruta === '/api/v1/autenticacion/registro' || ruta === '/api/v1/autenticacion/ingreso')
  ) {
    return true;
  }
  // Consultas publicas del catalogo de bienes, sala de subastas y verificador notarial/antifraude
  if (
    verbo === 'GET' &&
    !/^\/api\/v1\/subastas\/[^/]+\/postores$/.test(ruta) &&
    (ruta === '/api/v1/bienes' ||
      ruta.startsWith('/api/v1/bienes/') ||
      ruta === '/api/v1/subastas' ||
      ruta.startsWith('/api/v1/subastas/') ||
      ruta.startsWith('/api/v1/antifraude/') ||
      ruta.startsWith('/api/v1/notaria/') ||
      ruta.startsWith('/api/v1/auditoria/'))
  ) {
    return true;
  }
  // GraphQL permite consultas publicas de verificacion de certificados SHA-256
  if ((verbo === 'GET' || verbo === 'POST') && (ruta === '/graphql' || ruta.startsWith('/graphql/'))) {
    return true;
  }
  return false;
}

/**
 * Middleware centralizado de autenticacion Stateless JWT en la Puerta de Enlace.
 * Limpia encabezados `x-usuario-*` externos para evitar suplantacion de identidad.
 */
export function crearMiddlewareAutenticacionJwt(proveedorSecreto: () => string = obtenerSecretoJwt) {
  return (solicitud: Request, respuesta: Response, siguiente: NextFunction): void => {
    delete solicitud.headers['x-usuario-id'];
    delete solicitud.headers['x-usuario-correo'];
    delete solicitud.headers['x-usuario-rol'];

    const encabezadoAuth = solicitud.headers.authorization;
    const publica = esRutaPublica(solicitud.method, solicitud.originalUrl || solicitud.url);

    if (!encabezadoAuth && publica) {
      siguiente();
      return;
    }

    try {
      const credenciales = extraerYValidarTokenJwt(encabezadoAuth, proveedorSecreto());
      solicitud.headers['x-usuario-id'] = credenciales.usuarioId;
      solicitud.headers['x-usuario-correo'] = credenciales.correo;
      solicitud.headers['x-usuario-rol'] = credenciales.rol;
      siguiente();
    } catch (error) {
      respuesta.status(401).json({
        error: 'Acceso no autorizado en Puerta de Enlace API.',
        detalle: (error as Error).message
      });
    }
  };
}

export function motivoDenegacionPorRol(
  metodo: string,
  rutaOriginal: string,
  usuarioId: string | undefined,
  rol: string | undefined
): string | null {
  const solicitud = new URL(rutaOriginal, 'http://localhost');
  const verbo = metodo.toUpperCase();
  const ruta = solicitud.pathname;

  if (verbo === 'OPTIONS') return null;
  if (
    (verbo === 'PATCH' && /^\/api\/v1\/bienes\/[^/]+\/estado$/.test(ruta)) ||
    (verbo === 'POST' && /^\/api\/v1\/garantias\/retenciones(?:\/[^/]+\/compensacion)?$/.test(ruta)) ||
    (verbo === 'POST' && /^\/api\/v1\/subastas\/[^/]+\/cierre$/.test(ruta))
  ) {
    return 'Esta operación es interna y solo puede ser ejecutada por los microservicios autorizados.';
  }

  let rolesPermitidos: string[] | null = null;
  if (
    (verbo === 'POST' && ruta === '/api/v1/bienes') ||
    (verbo === 'POST' && ruta === '/api/v1/subastas')
  ) {
    rolesPermitidos = ['VENDEDOR', 'AMBOS'];
  } else if (
    (verbo === 'POST' && /^\/api\/v1\/subastas\/[^/]+\/pujas$/.test(ruta)) ||
    (verbo === 'POST' && ruta === '/api/v1/autopujas') ||
    (verbo === 'POST' && /^\/api\/v1\/billeteras\/[^/]+\/depositos$/.test(ruta))
  ) {
    rolesPermitidos = ['COMPRADOR', 'AMBOS'];
  }

  if (rolesPermitidos && !rolesPermitidos.includes(rol || '')) {
    return `Esta operación requiere uno de estos roles: ${rolesPermitidos.join(' o ')}.`;
  }

  const rutaBilletera = ruta.match(/^\/api\/v1\/billeteras\/([^/]+)(?:\/depositos)?$/);
  const rutaGarantias = ruta.match(/^\/api\/v1\/garantias\/usuario\/([^/]+)$/);
  const usuarioObjetivo = rutaBilletera?.[1] || rutaGarantias?.[1];
  if (
    usuarioObjetivo &&
    ((verbo === 'GET' && (rutaBilletera || rutaGarantias)) ||
      (verbo === 'POST' && rutaBilletera?.[0].endsWith('/depositos')))
  ) {
    let usuarioDecodificado: string;
    try {
      usuarioDecodificado = decodeURIComponent(usuarioObjetivo);
    } catch {
      return 'El identificador de usuario de la ruta no es válido.';
    }
    if (!usuarioId || usuarioDecodificado !== usuarioId) {
      return 'Solo puedes consultar o modificar la billetera de tu propia cuenta.';
    }
  }

  if (ruta === '/api/v1/autopujas' && verbo === 'GET') {
    if (!usuarioId || solicitud.searchParams.get('usuarioId') !== usuarioId) {
      return 'Solo puedes consultar tus propios agentes de autopuja.';
    }
  }

  return null;
}

export function crearMiddlewareAutorizacionPorRol() {
  return (solicitud: Request, respuesta: Response, siguiente: NextFunction): void => {
    const usuarioId = solicitud.headers['x-usuario-id'];
    const rol = solicitud.headers['x-usuario-rol'];
    const motivo = motivoDenegacionPorRol(
      solicitud.method,
      solicitud.originalUrl || solicitud.url,
      typeof usuarioId === 'string' ? usuarioId : undefined,
      typeof rol === 'string' ? rol : undefined
    );
    if (motivo) {
      respuesta.status(403).json({ error: motivo });
      return;
    }
    siguiente();
  };
}
