import { consultarApiRest } from './clienteApi';

export interface SubastaSeleccionable {
  id: string;
  bienId: string;
  tituloBien: string;
  vendedorId: string;
  fechaCierre: string;
  estado: string;
}

export async function listarSubastasActivas(): Promise<SubastaSeleccionable[]> {
  const subastas = await consultarApiRest<SubastaSeleccionable[]>('/api/v1/subastas');
  const ahora = Date.now();
  return subastas.filter((subasta) =>
    subasta.estado === 'ACTIVA' && new Date(subasta.fechaCierre).getTime() > ahora
  );
}

export async function listarPostoresSubasta(subastaId: string): Promise<string[]> {
  const respuesta = await consultarApiRest<{ postores: string[] }>(
    `/api/v1/subastas/${encodeURIComponent(subastaId)}/postores`
  );
  return respuesta.postores;
}
