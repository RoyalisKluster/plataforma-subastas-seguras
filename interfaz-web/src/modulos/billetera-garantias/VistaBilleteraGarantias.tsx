import { useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

interface BilleteraResumen {
  usuarioId: string;
  saldoTotal: number;
  saldoRetenido: number;
  saldoDisponible: number;
}

/**
 * MODULO DEL INTEGRANTE 2: Billetera y Custodia de Garantias Escrow (MS-3).
 * Carpeta aislada para evitar conflictos de merge con el Integrante 1.
 */
export function VistaBilleteraGarantias() {
  const [billetera, establecerBilletera] = useState<BilleteraResumen | null>(null);
  const [error, establecerError] = useState<string>('');

  useEffect(() => {
    consultarApiRest<BilleteraResumen>('/api/v1/billeteras/usr-comprador-01')
      .then(establecerBilletera)
      .catch((e: Error) => establecerError(e.message));
  }, []);

  return (
    <section>
      <h2>Billetera y Garantías Escrow Saga (MS-3: Python + FastAPI)</h2>
      <p>Responsable de rama: <strong>Integrante 2</strong>. Consume <code>/api/v1/billeteras</code> y <code>/api/v1/garantias</code>.</p>
      {error && <p style={{ color: '#b91c1c' }}>Aviso de conexión base: {error}</p>}
      {billetera && (
        <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
          <p><strong>Usuario:</strong> {billetera.usuarioId}</p>
          <p><strong>Saldo Total:</strong> ${billetera.saldoTotal.toFixed(2)}</p>
          <p><strong>Garantía Retenida (Escrow):</strong> ${billetera.saldoRetenido.toFixed(2)}</p>
          <p><strong>Saldo Disponible:</strong> ${billetera.saldoDisponible.toFixed(2)}</p>
        </div>
      )}
      {/* TODO [Integrante 2]: Agregar formulario de recarga de fondos e historial de retenciones/liberaciones Saga. */}
    </section>
  );
}
