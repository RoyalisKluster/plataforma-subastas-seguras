import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { IncomingMessage, ServerResponse } from 'http';
import dotenv from 'dotenv';
import { DisyuntorServicio } from './resiliencia-disyuntor';
import {
  crearMiddlewareAutenticacionJwt,
  crearMiddlewareAutorizacionPorRol,
  obtenerSecretoJwt
} from './seguridad-jwt';
import {
  ConflictoAutenticacionError,
  CredencialesInvalidasError,
  RepositorioUsuariosGateway,
  RepositorioUsuariosMemoriaGateway,
  RepositorioUsuariosPostgresGateway,
  RolUsuario,
  ServicioAutenticacionGateway,
  ValidacionAutenticacionError
} from './servicio-autenticacion';

dotenv.config();

// Validacion temprana de secreto criptografico al iniciar la pasarela
obtenerSecretoJwt();

const puerto = Number(process.env.PUERTO_PUERTA_ENLACE || 8080);

// Destinos internos de los 6 microservicios de responsabilidad unica
const URL_CATALOGO = process.env.URL_CATALOGO || 'http://servicio-catalogo:3001';
const URL_SUBASTAS = process.env.URL_SUBASTAS || 'http://servicio-subastas:3002';
const URL_BILLETERA = process.env.URL_BILLETERA || 'http://servicio-billetera:3003';
const URL_AUTOPUJA = process.env.URL_AUTOPUJA || 'http://servicio-autopuja:3004';
const URL_ANTIFRAUDE = process.env.URL_ANTIFRAUDE || 'http://servicio-antifraude:3005';
const URL_NOTARIA = process.env.URL_NOTARIA || 'http://servicio-notaria:3006';

const disyuntores = {
  catalogo: new DisyuntorServicio('servicio-catalogo'),
  subastas: new DisyuntorServicio('servicio-subastas'),
  billetera: new DisyuntorServicio('servicio-billetera'),
  autopuja: new DisyuntorServicio('servicio-autopuja'),
  antifraude: new DisyuntorServicio('servicio-antifraude'),
  notaria: new DisyuntorServicio('servicio-notaria')
};

function coincideRuta(rutaActual: string, prefijos: string[]): boolean {
  const ruta = rutaActual.split('?')[0];
  return prefijos.some((prefijo) => ruta === prefijo || ruta.startsWith(`${prefijo}/`));
}

function registrarRutaProtegidaConDisyuntor(
  aplicacion: express.Express,
  prefijos: string[],
  urlDestino: string,
  disyuntor: DisyuntorServicio
): void {
  const proxy = createProxyMiddleware({
    pathFilter: (pathname) => coincideRuta(pathname, prefijos),
    target: urlDestino,
    changeOrigin: true,
    proxyTimeout: 8000,
    timeout: 8000,
    on: {
      proxyRes: (respuestaRemota: IncomingMessage) => {
        const codigo = respuestaRemota.statusCode || 500;
        if (codigo >= 502) {
          disyuntor.registrarFallo();
        } else {
          disyuntor.registrarExito();
        }
      },
      error: (err: Error, _req: IncomingMessage, res: ServerResponse | NodeJS.WritableStream) => {
        disyuntor.registrarFallo();
        console.error(`[PUERTA-ENLACE] Fallo de red hacia ${disyuntor.nombreServicio}:`, err.message);
        if ('writeHead' in res && !res.headersSent) {
          res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              error: `El microservicio '${disyuntor.nombreServicio}' no responde temporalmente.`,
              estadoCircuito: disyuntor.obtenerEstado()
            })
          );
        }
      }
    }
  });

  aplicacion.use((solicitud: Request, respuesta: Response, siguiente: NextFunction) => {
    if (!coincideRuta(solicitud.originalUrl || solicitud.url, prefijos)) {
      siguiente();
      return;
    }

    if (!disyuntor.puedeEjecutar()) {
      respuesta.status(503).json({
        error: `Circuito abierto para '${disyuntor.nombreServicio}'. Solicitud rechazada preventivamente (Fail-Fast).`,
        servicio: disyuntor.nombreServicio,
        estadoCircuito: disyuntor.obtenerEstado()
      });
      return;
    }

    proxy(solicitud, respuesta, siguiente);
  });
}

async function iniciarServidor(): Promise<void> {
  const urlBdAuth = (process.env.BD_AUTENTICACION_URL || '').trim();
  const repositorioUsuarios: RepositorioUsuariosGateway = urlBdAuth
    ? new RepositorioUsuariosPostgresGateway(urlBdAuth)
    : new RepositorioUsuariosMemoriaGateway();

  await repositorioUsuarios.inicializar();
  const servicioAuth = new ServicioAutenticacionGateway(repositorioUsuarios, obtenerSecretoJwt);

  const aplicacion = express();
  aplicacion.use(cors());

  // Limitador de tasa de solicitudes (Rate Limiting)
  const limitadorSolicitudes = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Limite de solicitudes excedido. Intente nuevamente en un minuto.' }
  });
  aplicacion.use(limitadorSolicitudes);

  // Registro centralizado de trafico (Logging)
  aplicacion.use((solicitud: Request, _respuesta: Response, siguiente: NextFunction) => {
    console.log(`[PUERTA-ENLACE] ${new Date().toISOString()} | ${solicitud.method} ${solicitud.originalUrl}`);
    siguiente();
  });

  // Verificacion de salud de la Puerta de Enlace y estado de resiliencia de circuitos
  aplicacion.get('/salud', (_solicitud: Request, respuesta: Response) => {
    respuesta.status(200).json({
      servicio: 'puerta-enlace-api',
      estado: 'ACTIVO',
      autenticacionCentralizada: true,
      fecha: new Date().toISOString(),
      circuitos: Object.fromEntries(
        Object.values(disyuntores).map((d) => [
          d.nombreServicio,
          {
            estado: d.obtenerEstado(),
            fallosConsecutivos: d.obtenerFallosConsecutivos()
          }
        ])
      )
    });
  });

  // ========================================================================
  // AUTENTICACION CENTRALIZADA EN EL API GATEWAY (/api/v1/autenticacion/*)
  // Se aplica express.json() unicamente en estas rutas locales para no
  // consumir el stream HTTP de las rutas reenviadas por proxy.
  // ========================================================================
  const parsearJsonAuth = express.json();

  aplicacion.post('/api/v1/autenticacion/registro', parsearJsonAuth, async (req: Request, res: Response) => {
    try {
      const cuerpo = req.body as {
        nombre?: string;
        correo?: string;
        contrasena?: string;
        rol?: RolUsuario;
      };
      const resultado = await servicioAuth.registrarUsuario({
        nombre: cuerpo?.nombre || '',
        correo: cuerpo?.correo || '',
        contrasena: cuerpo?.contrasena || '',
        rol: (cuerpo?.rol || 'COMPRADOR') as RolUsuario
      });
      res.status(201).json(resultado);
    } catch (error) {
      if (error instanceof ValidacionAutenticacionError) {
        res.status(400).json({ error: error.message });
      } else if (error instanceof ConflictoAutenticacionError) {
        res.status(409).json({ error: error.message });
      } else {
        console.error('[PUERTA-ENLACE] Error registrando usuario:', error);
        res.status(500).json({ error: 'No fue posible registrar el usuario.' });
      }
    }
  });

  aplicacion.post('/api/v1/autenticacion/ingreso', parsearJsonAuth, async (req: Request, res: Response) => {
    try {
      const cuerpo = req.body as { correo?: string; contrasena?: string };
      const resultado = await servicioAuth.iniciarSesion({
        correo: cuerpo?.correo || '',
        contrasena: cuerpo?.contrasena || ''
      });
      res.status(200).json(resultado);
    } catch (error) {
      if (error instanceof ValidacionAutenticacionError) {
        res.status(400).json({ error: error.message });
      } else if (error instanceof CredencialesInvalidasError) {
        res.status(401).json({ error: error.message });
      } else {
        console.error('[PUERTA-ENLACE] Error autenticando usuario:', error);
        res.status(500).json({ error: 'No fue posible iniciar sesion.' });
      }
    }
  });

  // Validacion Stateless JWT e inyeccion segura de identidad hacia los microservicios
  aplicacion.use(crearMiddlewareAutenticacionJwt());
  aplicacion.use(crearMiddlewareAutorizacionPorRol());

  // Enrutamiento hacia los 6 microservicios de responsabilidad unica
  registrarRutaProtegidaConDisyuntor(aplicacion, ['/api/v1/bienes'], URL_CATALOGO, disyuntores.catalogo);
  registrarRutaProtegidaConDisyuntor(aplicacion, ['/api/v1/subastas'], URL_SUBASTAS, disyuntores.subastas);
  registrarRutaProtegidaConDisyuntor(
    aplicacion,
    ['/api/v1/billeteras', '/api/v1/garantias'],
    URL_BILLETERA,
    disyuntores.billetera
  );
  registrarRutaProtegidaConDisyuntor(aplicacion, ['/api/v1/autopujas'], URL_AUTOPUJA, disyuntores.autopuja);
  registrarRutaProtegidaConDisyuntor(
    aplicacion,
    ['/api/v1/antifraude', '/api/v1/auditoria/alertas'],
    URL_ANTIFRAUDE,
    disyuntores.antifraude
  );
  registrarRutaProtegidaConDisyuntor(
    aplicacion,
    ['/api/v1/notaria', '/api/v1/auditoria/certificados', '/graphql'],
    URL_NOTARIA,
    disyuntores.notaria
  );

  const servidor = aplicacion.listen(puerto, () => {
    console.log(`[PUERTA-ENLACE] Escuchando en el puerto ${puerto} (Auth JWT + 6 microservicios)`);
  });

  const cerrar = async () => {
    servidor.close();
    await repositorioUsuarios.cerrar();
  };
  process.once('SIGINT', () => void cerrar());
  process.once('SIGTERM', () => void cerrar());
}

iniciarServidor().catch((error: Error) => {
  console.error('[PUERTA-ENLACE] Error fatal al iniciar:', error);
  process.exitCode = 1;
});
