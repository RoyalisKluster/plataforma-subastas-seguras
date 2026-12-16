import { CustodiaGarantiaPuerto } from '../../dominio/puertos/puertos-subasta';

export class AdaptadorCustodiaGarantiaHttp implements CustodiaGarantiaPuerto {
  private readonly urlBase = process.env.URL_BILLETERA_GARANTIA || 'http://servicio-billetera-garantia:3003';

  async solicitarRetencionGarantia(parametros: {
    usuarioId: string;
    subastaId: string;
    montoPuja: number;
    referenciaTransaccion: string;
  }): Promise<{ retencionId: string; montoRetenido: number }> {
    const respuesta = await fetch(`${this.urlBase}/api/v1/garantias/retenciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parametros),
      signal: AbortSignal.timeout(5000)
    });
    if (!respuesta.ok) {
      throw new Error(`La retencion de garantia fallo (${respuesta.status}): ${await respuesta.text()}`);
    }
    const resultado = await respuesta.json() as { retencionId?: string; montoRetenido?: number };
    if (!resultado.retencionId || typeof resultado.montoRetenido !== 'number') {
      throw new Error('La billetera devolvio una respuesta de retencion invalida.');
    }
    return { retencionId: resultado.retencionId, montoRetenido: resultado.montoRetenido };
  }

  async compensarRetencionGarantia(retencionId: string, motivo: string): Promise<void> {
    const respuesta = await fetch(
      `${this.urlBase}/api/v1/garantias/retenciones/${encodeURIComponent(retencionId)}/compensacion`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo }),
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!respuesta.ok) {
      throw new Error(`La compensacion de garantia fallo (${respuesta.status}): ${await respuesta.text()}`);
    }
  }
}
