import express, { NextFunction, Request, Response, RequestHandler } from 'express';
import cors from 'cors';
import { Subasta } from './dominio/agregados/subasta';
import {
  AutopujaVendedorProhibidaExcepcion,
  PujaInferiorAlIncrementoMinimoExcepcion,
  SubastaAunNoCerrableExcepcion,
  SubastaNoActivaExcepcion
} from './dominio/agregados/subasta';
import { ServicioAplicacionSubastas } from './aplicacion/casos-uso/servicio-aplicacion-subastas';
import { RepositorioSubastasPostgres } from './infraestructura/adaptadores-salida/repositorio-subastas-postgres';
import { BloqueoDistribuidoRedis } from './infraestructura/adaptadores-salida/bloqueo-distribuido-redis';
import { AdaptadorCustodiaGarantiaHttp } from './infraestructura/adaptadores-salida/adaptador-custodia-garantia-http';
import { AdaptadorCatalogoHttp } from './infraestructura/adaptadores-salida/adaptador-catalogo-http';
import { PublicadorEventosRabbitMQ } from './infraestructura/adaptadores-salida/publicador-eventos-rabbitmq';

function resumenSubasta(subasta: Subasta) {
  const pujaLider = subasta.obtenerPujaLider();
  return {
    id: subasta.id,
    bienId: subasta.bienId,
    tituloBien: subasta.tituloBien,
    vendedorId: subasta.vendedorId,
    precioBase: subasta.precioBase.valor,
    precioReserva: subasta.precioReserva.valor,
    incrementoMinimo: subasta.incrementoMinimo.valor,
    pujaActual: pujaLider?.monto.valor ?? null,
    postorLiderId: pujaLider?.postorId ?? null,
    fechaCierre: subasta.obtenerFechaCierre().toISOString(),
    estado: subasta.obtenerEstado()
  };
}

function manejarAsync(manejador: (req: Request, res: Response) => Promise<void>): RequestHandler {
  return (req, res, siguiente: NextFunction) => {
    void manejador(req, res).catch(siguiente);
  };
}

async function iniciarServidor() {
  const repositorio = new RepositorioSubastasPostgres();
  const bloqueo = new BloqueoDistribuidoRedis();
  const eventos = new PublicadorEventosRabbitMQ();
  await repositorio.inicializar();
  await bloqueo.conectar();
  await eventos.conectar();

  const servicioSubastas = new ServicioAplicacionSubastas(
    repositorio,
    new AdaptadorCustodiaGarantiaHttp(),
    eventos,
    bloqueo,
    new AdaptadorCatalogoHttp()
  );
  await servicioSubastas.crearSubastaBaseDemo();
  await eventos.consumirAlertasCongelamiento(({ subastaId }) =>
    servicioSubastas.procesarCongelamientoPorFraude(subastaId)
  );

  const aplicacion = express();
  aplicacion.use(cors());
  aplicacion.use(express.json());

  aplicacion.get('/salud', (_req: Request, res: Response) => {
    res.status(200).json({
      servicio: 'servicio-subastas-pujas',
      tecnologia: 'TypeScript + Node.js Hexagonal',
      estado: 'ACTIVO'
    });
  });

  aplicacion.get('/api/v1/subastas', manejarAsync(async (_req, res) => {
    const lista = await servicioSubastas.listarSubastas();
    res.status(200).json(lista.map(resumenSubasta));
  }));

  aplicacion.get('/api/v1/subastas/:id', manejarAsync(async (req, res) => {
    const subasta = await servicioSubastas.obtenerSubasta(req.params.id);
    if (!subasta) {
      res.status(404).json({ error: 'Subasta no encontrada.' });
      return;
    }
    res.status(200).json(resumenSubasta(subasta));
  }));

  aplicacion.post('/api/v1/subastas', manejarAsync(async (req, res) => {
    const cuerpo = req.body as {
      bienId?: string;
      tituloBien?: string;
      vendedorId?: string;
      precioBase?: number;
      precioReserva?: number;
      incrementoMinimo?: number;
      fechaCierre?: string;
    };
    if (!cuerpo.bienId || !cuerpo.tituloBien?.trim() || !cuerpo.vendedorId ||
        typeof cuerpo.precioBase !== 'number' || typeof cuerpo.precioReserva !== 'number' ||
        typeof cuerpo.incrementoMinimo !== 'number' || !cuerpo.fechaCierre) {
      res.status(400).json({ error: 'Los datos de creacion de subasta son obligatorios.' });
      return;
    }
    const subasta = await servicioSubastas.crearSubasta({
      bienId: cuerpo.bienId,
      tituloBien: cuerpo.tituloBien.trim(),
      vendedorId: cuerpo.vendedorId,
      precioBase: cuerpo.precioBase,
      precioReserva: cuerpo.precioReserva,
      incrementoMinimo: cuerpo.incrementoMinimo,
      fechaCierre: cuerpo.fechaCierre
    });
    res.status(201).json(resumenSubasta(subasta));
  }));

  aplicacion.post('/api/v1/subastas/:id/pujas', manejarAsync(async (req, res) => {
    const cuerpo = req.body as { postorId?: string; monto?: number; origen?: 'MANUAL' | 'AGENTE_AUTOPUJA' };
    if (!cuerpo.postorId || typeof cuerpo.monto !== 'number' ||
        (cuerpo.origen !== undefined && !['MANUAL', 'AGENTE_AUTOPUJA'].includes(cuerpo.origen))) {
      res.status(400).json({ error: 'postorId y monto valido son obligatorios.' });
      return;
    }
    const subasta = await servicioSubastas.realizarPuja({
      subastaId: req.params.id,
      postorId: cuerpo.postorId,
      monto: cuerpo.monto,
      origen: cuerpo.origen || 'MANUAL'
    });
    res.status(201).json(resumenSubasta(subasta));
  }));

  aplicacion.post('/api/v1/subastas/:id/cierre', manejarAsync(async (req, res) => {
    const subasta = await servicioSubastas.cerrarSubasta(req.params.id);
    res.status(200).json(resumenSubasta(subasta));
  }));

  aplicacion.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
    const conflicto = error instanceof AutopujaVendedorProhibidaExcepcion ||
      error instanceof PujaInferiorAlIncrementoMinimoExcepcion ||
      error instanceof SubastaAunNoCerrableExcepcion ||
      error instanceof SubastaNoActivaExcepcion ||
      /otra puja|ya se encuentra vinculado/i.test(error.message);
    console.error('[SUBASTAS-API] Error procesando solicitud:', error);
    res.status(conflicto ? 409 : 500).json({ error: error.message || 'Error interno del servicio.' });
  });

  const puerto = Number(process.env.PUERTO_SUBASTAS_PUJAS || 3002);
  const servidor = aplicacion.listen(puerto, () => {
    console.log(`[SUBASTAS-PUJAS] Microservicio activo en puerto ${puerto}`);
  });

  const cerrar = async () => {
    servidor.close();
    await Promise.all([repositorio.cerrar(), bloqueo.cerrar(), eventos.cerrar()]);
  };
  process.once('SIGINT', () => void cerrar());
  process.once('SIGTERM', () => void cerrar());
}

iniciarServidor().catch((error: Error) => {
  console.error('[SUBASTAS-PUJAS] No fue posible iniciar el servicio:', error);
  process.exitCode = 1;
});
