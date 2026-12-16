import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import dotenv from 'dotenv';

dotenv.config();

const aplicacion = express();
const puerto = Number(process.env.PUERTO_PUERTA_ENLACE || 8080);

aplicacion.use(cors());

// Limitador de tasa de solicitudes (Rate Limiting - Unidad 2)
const limitadorSolicitudes = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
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

// TODO [Integrante 2]: Implementar middleware `verificarTokenJwt` para proteger rutas privadas
// e inyectar encabezados `x-usuario-id` y `x-usuario-rol` hacia los microservicios internos.
// TODO [Integrante 2]: Incorporar politica de resiliencia (Circuit Breaker / Reintentos) ante caida de servicios.

// Verificacion de salud de la Puerta de Enlace
aplicacion.get('/salud', (_solicitud: Request, respuesta: Response) => {
  respuesta.status(200).json({
    servicio: 'puerta-enlace-api',
    estado: 'ACTIVO',
    fecha: new Date().toISOString()
  });
});

// Destinos internos de los 5 microservicios
const URL_IDENTIDAD_CATALOGO = process.env.URL_IDENTIDAD_CATALOGO || 'http://servicio-identidad-catalogo:3001';
const URL_SUBASTAS_PUJAS = process.env.URL_SUBASTAS_PUJAS || 'http://servicio-subastas-pujas:3002';
const URL_BILLETERA_GARANTIA = process.env.URL_BILLETERA_GARANTIA || 'http://servicio-billetera-garantia:3003';
const URL_AUTOPUJA_AGENTES = process.env.URL_AUTOPUJA_AGENTES || 'http://servicio-autopuja-agentes:3004';
const URL_ANTIFRAUDE_NOTARIA = process.env.URL_ANTIFRAUDE_NOTARIA || 'http://servicio-antifraude-notaria:3005';

const coincideRuta = (pathname: string, prefijos: string[]): boolean => {
  const ruta = pathname.split('?')[0];
  return prefijos.some((prefijo) => ruta === prefijo || ruta.startsWith(`${prefijo}/`));
};

// Enrutamiento centralizado hacia los microservicios (API Gateway Pattern)
aplicacion.use(createProxyMiddleware({
  pathFilter: (pathname) => coincideRuta(pathname, ['/api/v1/autenticacion', '/api/v1/usuarios', '/api/v1/bienes']),
  target: URL_IDENTIDAD_CATALOGO,
  changeOrigin: true
}));

aplicacion.use(createProxyMiddleware({
  pathFilter: (pathname) => coincideRuta(pathname, ['/api/v1/subastas']),
  target: URL_SUBASTAS_PUJAS,
  changeOrigin: true
}));

aplicacion.use(createProxyMiddleware({
  pathFilter: (pathname) => coincideRuta(pathname, ['/api/v1/billeteras', '/api/v1/garantias']),
  target: URL_BILLETERA_GARANTIA,
  changeOrigin: true
}));

aplicacion.use(createProxyMiddleware({
  pathFilter: (pathname) => coincideRuta(pathname, ['/api/v1/autopujas']),
  target: URL_AUTOPUJA_AGENTES,
  changeOrigin: true
}));

aplicacion.use(createProxyMiddleware({
  pathFilter: (pathname) => coincideRuta(pathname, ['/api/v1/auditoria', '/graphql']),
  target: URL_ANTIFRAUDE_NOTARIA,
  changeOrigin: true
}));

aplicacion.listen(puerto, () => {
  console.log(`[PUERTA-ENLACE] Escuchando en el puerto ${puerto}`);
});
