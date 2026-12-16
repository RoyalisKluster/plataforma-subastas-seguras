// Cliente HTTP centralizado: TODA comunicacion pasa exclusivamente por puerta-enlace-api
export const URL_PUERTA_ENLACE =
  (import.meta as unknown as { env: Record<string, string> }).env?.VITE_URL_PUERTA_ENLACE ||
  'http://localhost:8080';

export async function consultarApiRest<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await fetch(`${URL_PUERTA_ENLACE}${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      ...(sessionStorage.getItem('token') ? { Authorization: `Bearer ${sessionStorage.getItem('token')}` } : {}),
      ...(opciones?.headers || {})
    }
  });
  if (!respuesta.ok) {
    const detalle = await respuesta.text();
    throw new Error(`Error HTTP ${respuesta.status}: ${detalle}`);
  }
  return respuesta.json() as Promise<T>;
}

export async function consultarApiGraphQL<T>(consulta: string, variables?: Record<string, unknown>): Promise<T> {
  const respuesta = await consultarApiRest<{ data: T; errors?: Array<{ message: string }> }>('/graphql', {
    method: 'POST',
    body: JSON.stringify({ query: consulta, variables })
  });
  if (respuesta.errors && respuesta.errors.length > 0) {
    throw new Error(respuesta.errors[0].message);
  }
  return respuesta.data;
}
