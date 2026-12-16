import express, { Request, Response } from 'express';
import cors from 'cors';
import { Subasta } from './dominio/agregados/subasta';
import {
  CustodiaGarantiaPuerto,
  PublicadorEventosSubastaPuerto,
  RepositorioSubastasPuerto
} from './dominio/puertos/puertos-subasta';
import { ServicioAplicacionSubastas } from './aplicacion/casos-uso/servicio-aplicacion-subastas';

// Adaptadores base iniciales (Proyecto Base - Opcion A)
// TODO [Integrante 1]: Extraer a `src/infraestructura/adaptadores-salida/` implementando
// PostgreSQL (`pg`), Redis (`redis`), Cliente HTTP con reintentos hacia Billetera y RabbitMQ (`amqplib`).
class RepositorioSubastasMemoriaBase implements RepositorioSubastasPuerto {
  private readonly mapa = new Map<string, Subasta>();
  async guardar(subasta: Subasta): Promise<void> {
    this.mapa.set(subasta.id, subasta);
  }
  async obtenerPorId(id: string): Promise<Subasta | null> {
    return this.mapa.get(id) || null;
  }
  async listarTodas(): Promise<Subasta[]> {
    return Array.from(this.mapa.values());
  }
}

class CustodiaGarantiaSimuladaBase implements CustodiaGarantiaPuerto {
  async solicitarRetencionGarantia() {
    return { retencionId: `ret-base-${Date.now()}`, montoRetenido: 0 };
  }
  async compensarRetencionGarantia(): Promise<void> {}
}

class PublicadorEventosConsolaBase implements PublicadorEventosSubastaPuerto {
  async publicarEvento(tipoEvento: string, datos: Record<string, unknown>): Promise<void> {
    console.log(`[SUBASTAS-EVENTO-BASE] ${tipoEvento}`, datos);
  }
}

async function iniciarServidor() {
  const aplicacion = express();
  aplicacion.use(cors());
  aplicacion.use(express.json());

  const servicioSubastas = new ServicioAplicacionSubastas(
    new RepositorioSubastasMemoriaBase(),
    new CustodiaGarantiaSimuladaBase(),
    new PublicadorEventosConsolaBase()
  );
  await servicioSubastas.crearSubastaBaseDemo();

  aplicacion.get('/salud', (_req: Request, res: Response) => {
    res.status(200).json({
      servicio: 'servicio-subastas-pujas',
      tecnologia: 'TypeScript + Node.js Hexagonal',
      estado: 'ACTIVO'
    });
  });

  aplicacion.get('/api/v1/subastas', async (_req: Request, res: Response) => {
    const lista = await servicioSubastas.listarSubastas();
    res.status(200).json(
      lista.map((s) => ({
        id: s.id,
        bienId: s.bienId,
        tituloBien: s.tituloBien,
        vendedorId: s.vendedorId,
        precioBase: s.precioBase.valor,
        incrementoMinimo: s.incrementoMinimo.valor,
        pujaActual: s.obtenerPujaLider()?.monto.valor ?? null,
        fechaCierre: s.obtenerFechaCierre().toISOString(),
        estado: s.obtenerEstado()
      }))
    );
  });

  const puerto = Number(process.env.PUERTO_SUBASTAS_PUJAS || 3002);
  aplicacion.listen(puerto, () => {
    console.log(`[SUBASTAS-PUJAS] Microservicio activo en puerto ${puerto}`);
  });
}

iniciarServidor();
