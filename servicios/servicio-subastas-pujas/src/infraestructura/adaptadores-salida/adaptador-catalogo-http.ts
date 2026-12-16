import { CatalogoBienesPuerto } from '../../dominio/puertos/puertos-subasta';

export class AdaptadorCatalogoHttp implements CatalogoBienesPuerto {
  private readonly urlBase = process.env.URL_IDENTIDAD_CATALOGO || 'http://servicio-identidad-catalogo:3001';

  async reservarBien(bienId: string): Promise<void> {
    await this.cambiarEstado(bienId, 'EN_SUBASTA');
  }

  async liberarBien(bienId: string): Promise<void> {
    await this.cambiarEstado(bienId, 'DISPONIBLE');
  }

  private async cambiarEstado(bienId: string, estado: string): Promise<void> {
    const respuesta = await fetch(
      `${this.urlBase}/api/v1/bienes/${encodeURIComponent(bienId)}/estado`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
        signal: AbortSignal.timeout(5000)
      }
    );
    if (!respuesta.ok) {
      throw new Error(`No fue posible reservar el bien ${bienId} (${respuesta.status}): ${await respuesta.text()}`);
    }
  }
}
