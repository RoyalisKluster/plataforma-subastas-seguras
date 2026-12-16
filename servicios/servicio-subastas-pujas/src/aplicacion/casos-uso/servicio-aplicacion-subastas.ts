import { Dinero, Subasta } from '../../dominio/agregados/subasta';
import {
  CustodiaGarantiaPuerto,
  PublicadorEventosSubastaPuerto,
  RepositorioSubastasPuerto
} from '../../dominio/puertos/puertos-subasta';

/**
 * Servicio de Aplicacion (Casos de Uso de Subastas y Pujas).
 * Orquesta los puertos de salida manteniendo puro el modelo de dominio.
 */
export class ServicioAplicacionSubastas {
  constructor(
    private readonly repositorioSubastas: RepositorioSubastasPuerto,
    private readonly custodiaGarantia: CustodiaGarantiaPuerto,
    private readonly publicadorEventos: PublicadorEventosSubastaPuerto
  ) {}

  async listarSubastas(): Promise<Subasta[]> {
    return this.repositorioSubastas.listarTodas();
  }

  async crearSubastaBaseDemo(): Promise<void> {
    const existentes = await this.repositorioSubastas.listarTodas();
    if (existentes.length === 0) {
      const cierre = new Date(Date.now() + 60 * 60 * 1000);
      const demo = new Subasta(
        'sub-demo-01',
        'bien-demo-01',
        'Reloj Mecanico Suizo Edicion Coleccionista',
        'usr-vendedor-01',
        new Dinero(450),
        new Dinero(500),
        new Dinero(25),
        cierre
      );
      await this.repositorioSubastas.guardar(demo);
    }
  }

  // TODO [Integrante 1]: Implementar casos de uso completos:
  // 1. `crearSubasta(...)` consultando primero `servicio-identidad-catalogo` para reservar el bien.
  // 2. `realizarPuja(...)` con bloqueo de concurrencia Redis, paso Saga `solicitarRetencionGarantia`,
  //    compensacion automatica si falla el dominio, y emision de eventos `subasta.puja.registrada`
  //    y `subasta.postor.superado` hacia RabbitMQ.
  // 3. `procesarCongelamientoPorFraude(...)` al consumir `antifraude.alerta.congelamiento`.
  // 4. `cerrarSubasta(...)` emitiendo `subasta.cerrada.adjudicada`.
}
