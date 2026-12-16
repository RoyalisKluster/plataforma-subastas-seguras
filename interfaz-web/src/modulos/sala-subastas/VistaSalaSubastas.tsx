import { useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

interface SubastaResumen {
  id: string;
  tituloBien: string;
  precioBase: number;
  incrementoMinimo: number;
  pujaActual: number | null;
  fechaCierre: string;
  estado: string;
}

/**
 * MODULO DEL INTEGRANTE 1: Sala de Subastas en Vivo y Agentes de Autopuja (MS-2 + MS-4).
 */
export function VistaSalaSubastas() {
  const [subastas, establecerSubastas] = useState<SubastaResumen[]>([]);
  const [error, establecerError] = useState<string>('');

  useEffect(() => {
    consultarApiRest<SubastaResumen[]>('/api/v1/subastas')
      .then(establecerSubastas)
      .catch((e: Error) => establecerError(e.message));
  }, []);

  return (
    <section>
      <h2>Sala de Subastas y Agentes de Autopuja (MS-2: Node/TS + MS-4: Go)</h2>
      <p>Responsable de rama: <strong>Integrante 1</strong>. Consume <code>/api/v1/subastas</code> y <code>/api/v1/autopujas</code>.</p>
      {error && <p style={{ color: '#b91c1c' }}>Aviso de conexión base: {error}</p>}
      <ul>
        {subastas.map((s) => (
          <li key={s.id} style={{ marginBottom: '0.75rem' }}>
            <strong>{s.tituloBien}</strong> — Base: ${s.precioBase} | Puja actual:{' '}
            {s.pujaActual ? `$${s.pujaActual}` : 'Sin pujas'} | Estado: <code>{s.estado}</code>
          </li>
        ))}
      </ul>
      {/* TODO [Integrante 1]: Implementar panel interactivo de puja manual, temporizador Anti-Sniping y formulario de Agente Autopuja. */}
    </section>
  );
}
