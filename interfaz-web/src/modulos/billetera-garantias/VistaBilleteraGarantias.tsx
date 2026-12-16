import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

interface BilleteraResumen {
  usuarioId: string;
  saldoTotal: number;
  saldoRetenido: number;
  saldoDisponible: number;
}

interface RetencionResumen {
  retencionId: string;
  usuarioId: string;
  subastaId: string;
  montoPuja: number;
  montoRetenido: number;
  referenciaTransaccion: string;
  estado: 'RETENIDO' | 'LIBERADO' | 'EJECUTADO';
  motivo: string;
  fechaActualizacion: string;
}

interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
  rol: string;
}

const leerUsuarioSesion = (): UsuarioSesion | null => {
  const guardado = sessionStorage.getItem('usuario');
  return guardado ? (JSON.parse(guardado) as UsuarioSesion) : null;
};

/**
 * MODULO DEL INTEGRANTE 2: Billetera y Custodia de Garantias Escrow (MS-3: FastAPI + PostgreSQL).
 */
export function VistaBilleteraGarantias() {
  const [usuario] = useState<UsuarioSesion | null>(leerUsuarioSesion);
  const [billetera, establecerBilletera] = useState<BilleteraResumen | null>(null);
  const [retenciones, establecerRetenciones] = useState<RetencionResumen[]>([]);
  const [mensaje, establecerMensaje] = useState('');
  const [error, establecerError] = useState('');

  async function cargarDatosFinancieros(usuarioId: string) {
    const [datosBilletera, listaRetenciones] = await Promise.all([
      consultarApiRest<BilleteraResumen>(`/api/v1/billeteras/${encodeURIComponent(usuarioId)}`),
      consultarApiRest<RetencionResumen[]>(`/api/v1/garantias/usuario/${encodeURIComponent(usuarioId)}`)
    ]);
    establecerBilletera(datosBilletera);
    establecerRetenciones(listaRetenciones);
  }

  useEffect(() => {
    if (!usuario) return;
    const actualizar = () =>
      cargarDatosFinancieros(usuario.id).catch((e: Error) => establecerError(e.message));
    actualizar();
    const intervalo = window.setInterval(actualizar, 4000);
    return () => window.clearInterval(intervalo);
  }, [usuario]);

  async function depositarFondos(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    const monto = Number(datos.get('monto'));
    const referenciaUsuario = String(datos.get('referencia') || '').trim();
    const referencia = referenciaUsuario || `recarga-${Date.now()}`;

    try {
      await consultarApiRest(`/api/v1/billeteras/${encodeURIComponent(usuario.id)}/depositos`, {
        method: 'POST',
        body: JSON.stringify({ monto, referencia })
      });
      formulario.reset();
      establecerMensaje(`Depósito de $${monto.toFixed(2)} acreditado correctamente.`);
      await cargarDatosFinancieros(usuario.id);
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  if (!usuario) {
    return (
      <section>
        <h2>Billetera y Garantías Escrow Saga (MS-3: Python + FastAPI)</h2>
        <p role="status">
          Inicia sesión o regístrate primero en la pestaña <strong>1. Catálogo e Identidad</strong> para consultar tu
          saldo protegido por JWT, recargar fondos y auditar tus retenciones de garantía Escrow.
        </p>
      </section>
    );
  }

  return (
    <section>
      <h2>Billetera y Garantías Escrow Saga (MS-3: Python + FastAPI)</h2>
      <p>
        Titular autenticado: <strong>{usuario.nombre}</strong> (<code>{usuario.id}</code>). Cada puja retiene el 10%
        de garantía en custodia y lo libera automáticamente por eventos si tu oferta es superada.
      </p>
      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}
      {mensaje && <p role="status">{mensaje}</p>}

      {billetera && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem'
          }}
        >
          <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
            <strong>Saldo Total</strong>
            <p style={{ fontSize: '1.4rem', margin: '0.4rem 0 0' }}>${billetera.saldoTotal.toFixed(2)}</p>
          </div>
          <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
            <strong>Garantía Retenida (Escrow)</strong>
            <p style={{ fontSize: '1.4rem', margin: '0.4rem 0 0', color: '#b45309' }}>
              ${billetera.saldoRetenido.toFixed(2)}
            </p>
          </div>
          <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
            <strong>Saldo Disponible</strong>
            <p style={{ fontSize: '1.4rem', margin: '0.4rem 0 0', color: '#15803d' }}>
              ${billetera.saldoDisponible.toFixed(2)}
            </p>
          </div>
        </div>
      )}

      <form onSubmit={depositarFondos} style={{ marginBottom: '1.5rem' }}>
        <h3>Recargar fondos en billetera</h3>
        <label>
          Monto a depositar ($){' '}
          <input name="monto" type="number" min="0.01" step="0.01" required placeholder="250.00" />
        </label>{' '}
        <label>
          Referencia (opcional, idempotente){' '}
          <input name="referencia" maxLength={80} placeholder="transf-banco-001" />
        </label>{' '}
        <button type="submit">Depositar fondos</button>
      </form>

      <h3>Historial de Retenciones y Compensaciones Saga</h3>
      {retenciones.length === 0 ? (
        <p>Aún no registras retenciones de garantía Escrow.</p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #cbd5e1' }}>
              <th style={{ padding: '0.5rem' }}>Retención</th>
              <th style={{ padding: '0.5rem' }}>Subasta</th>
              <th style={{ padding: '0.5rem' }}>Puja</th>
              <th style={{ padding: '0.5rem' }}>Garantía (10%)</th>
              <th style={{ padding: '0.5rem' }}>Estado</th>
              <th style={{ padding: '0.5rem' }}>Detalle Saga</th>
            </tr>
          </thead>
          <tbody>
            {retenciones.map((r) => (
              <tr key={r.retencionId} style={{ borderBottom: '1px solid #e2e8f0' }}>
                <td style={{ padding: '0.5rem' }}>
                  <code>{r.retencionId}</code>
                </td>
                <td style={{ padding: '0.5rem' }}>
                  <code>{r.subastaId}</code>
                </td>
                <td style={{ padding: '0.5rem' }}>${r.montoPuja.toFixed(2)}</td>
                <td style={{ padding: '0.5rem' }}>${r.montoRetenido.toFixed(2)}</td>
                <td style={{ padding: '0.5rem' }}>
                  <code>{r.estado}</code>
                </td>
                <td style={{ padding: '0.5rem' }}>{r.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
