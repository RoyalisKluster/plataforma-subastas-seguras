import { useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

interface BienResumen {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  condicion: string;
  tasacionBase: number;
  estado: string;
}

/**
 * MODULO DEL INTEGRANTE 1: Identidad JWT y Catalogo de Bienes Fisicos.
 * Carpeta aislada para evitar conflictos de merge con el Integrante 2.
 */
export function VistaCatalogoIdentidad() {
  const [bienes, establecerBienes] = useState<BienResumen[]>([]);
  const [error, establecerError] = useState<string>('');

  useEffect(() => {
    consultarApiRest<BienResumen[]>('/api/v1/bienes')
      .then(establecerBienes)
      .catch((e: Error) => establecerError(e.message));
  }, []);

  return (
    <section>
      <h2>Catálogo de Bienes e Identidad (MS-1: NestJS)</h2>
      <p>Responsable de rama: <strong>Integrante 1</strong>. Consume <code>/api/v1/bienes</code> vía Puerta de Enlace.</p>
      {error && <p style={{ color: '#b91c1c' }}>Aviso de conexión base: {error}</p>}
      <ul>
        {bienes.map((b) => (
          <li key={b.id} style={{ marginBottom: '0.75rem' }}>
            <strong>{b.titulo}</strong> ({b.categoria} - {b.condicion}) — Tasación base: ${b.tasacionBase} — Estado:{' '}
            <code>{b.estado}</code>
          </li>
        ))}
      </ul>
      {/* TODO [Integrante 1]: Agregar formularios de Registro/Ingreso JWT y alta de nuevos bienes fisicos. */}
    </section>
  );
}
