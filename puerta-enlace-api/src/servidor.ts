import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { IncomingMessage, ServerResponse } from 'http';
import dotenv from 'dotenv';
import { DisyuntorServicio } from './resiliencia-disyuntor';
import { crearMiddlewareAutenticacionJwt, obtenerSecretoJwt } from './seguridad-jwt';

dotenv.config();

// Validacion temprana de secreto criptografico al iniciar la pasarela
obtenerSecretoJwt();

const aplicacion = express();
const puerto = Number(process.env.PUERTO_PUERTA_ENLACE || 8080);

aplicacion.use(cors());

// Limitador de tasa de solicitudes (Rate Limiting - Unidad 2)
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

// Registro de disyuntores (Circuit Breakers) por microservicio
const disyuntores = {
  identidadCatalogo: new DisyuntorServicio('servicio-identidad-catalogo'),
  subastasPujas: new DisyuntorServicio('servicio-subastas-pujas'),
  billeteraGarantia: new DisyuntorServicio('servicio-billetera-garantia'),
  autopujaAgentes: new DisyuntorServicio('servicio-autopuja-agentes'),
  antifraudeNotaria: new DisyuntorServicio('servicio-antifraude-notaria')
};

// Verificacion de salud de la Puerta de Enlace y estado de resiliencia de circuitos
aplicacion.get('/salud', (_solicitud: Request, respuesta: Response) => {
  respuesta.status(200).json({
    servicio: 'puerta-enlace-api',
    estado: 'ACTIVO',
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

// Autenticacion Stateless JWT e inyeccion segura de identidad hacia los microservicios
aplicacion.use(crearMiddlewareAutenticacionJwt());

// Destinos internos de los 5 microservicios
const URL_IDENTIDAD_CATALOGO = process.env.URL_IDENTIDAD_CATALOGO || 'http://servicio-identidad-catalogo:3001';
const URL_SUBASTAS_PUJAS = process.env.URL_SUBASTAS_PUJAS || 'http://servicio-subastas-pujas:3002';
const URL_BILLETERA_GARANTIA = process.env.URL_BILLETERA_GARANTIA || 'http://servicio-billetera-garantia:3003';
const URL_AUTOPUJA_AGENTES = process.env.URL_AUTOPUJA_AGENTES || 'http://servicio-autopuja-agentes:3004';
const URL_ANTIFRAUDE_NOTARIA = process.env.URL_ANTIFRAUDE_NOTARIA || 'http://servicio-antifraude-notaria:3005';

function registrarRutaProtegidaConDisyuntor(
  patronesRuta: string[],
  urlDestino: string,
  disyuntor: DisyuntorServicio
): void {
  const proxy = createProxyMiddleware({
    pathFilter: patronesRuta,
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
    const rutaActual = (solicitud.originalUrl || solicitud.url).split('?')[0];
    const coincide = patronesRuta.some((patron) =>
      patron.endsWith('/**')
        ? rutaActual.startsWith(patron.slice(0, -3) + '/')
        : rutaActual === patron
    );

    if (!coincide) {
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

registrarRutaProtegidaConDisyuntor(
  [
    '/api/v1/autenticacion/**',
    '/api/v1/autenticacion',
    '/api/v1/usuarios/**',
    '/api/v1/usuarios',
    '/api/v1/bienes/**',
    '/api/v1/bienes'
  ],
  URL_IDENTIDAD_CATALOGO,
  disyuntores.identidadCatalogo
);

registrarRutaProtegidaConDisyuntor(
  ['/api/v1/subastas/**', '/api/v1/subastas'],
  URL_SUBASTAS_PUJAS,
  disyuntores.subastasPujas
);

registrarRutaProtegidaConDisyuntor(
  ['/api/v1/billeteras/**', '/api/v1/billeteras', '/api/v1/garantias/**', '/api/v1/garantias'],
  URL_BILLETERA_GARANTIA,
  disyuntores.billeteraGarantia
);

registrarRutaProtegidaConDisyuntor(
  ['/api/v1/autopujas/**', '/api/v1/autopujas'],
  URL_AUTOPUJA_AGENTES,
  disyuntores.autopujaAgentes
);

registrarRutaProtegidaConDisyuntor(
  ['/api/v1/auditoria/**', '/api/v1/auditoria', '/graphql/**', '/graphql'],
  URL_ANTIFRAUDE_NOTARIA,
  disyuntores.antifraudeNotaria
);

const servidor = aplicacion.listen(puerto, () => {
  console.log(`[PUERTA-ENLACE] Escuchando en el puerto ${puerto}`);
});

process.once('SIGINT', () => servidor.close());
process.once('SIGTERM', () => servidor.close());
