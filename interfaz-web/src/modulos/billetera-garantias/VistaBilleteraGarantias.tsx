import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';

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
  const [mensaje, establecerMensaje] = useState('');

  async function depositar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest(
        '/api/v1/billeteras/usr-comprador-01/depositos',
        { method: 'POST', body: JSON.stringify({ monto: Number(datos.get('monto')), referencia: 'recarga-manual' }) }
      );
      const actualizada = await consultarApiRest<BilleteraResumen>('/api/v1/billeteras/usr-comprador-01');
      establecerBilletera(actualizada);
      establecerMensaje('El depósito fue registrado.');
      formulario.reset();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  useEffect(() => {
    consultarApiRest<BilleteraResumen>('/api/v1/billeteras/usr-comprador-01')
      .then(establecerBilletera)
      .catch((e: Error) => establecerError(e.message));
  }, []);

  const porcentajeRetenido = billetera && billetera.saldoTotal > 0
    ? Math.min(100, (billetera.saldoRetenido / billetera.saldoTotal) * 100)
    : 0;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Custodia y fondos · MS-03</div>
          <h1 className="page-title">Billetera y garantías</h1>
          <p className="page-description">Control de fondos disponibles y garantías retenidas durante el ciclo de puja.</p>
        </div>
        <span className="badge dark">ESCROW ACTIVO</span>
      </div>

      {error && <p className="notice error" role="alert">Aviso de conexión: {error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      <div className="split-layout wallet-layout">
        <div>
          <div className="wallet-hero">
            <div className="wallet-label">Saldo total · {billetera?.usuarioId ?? 'usr-comprador-01'}</div>
            <div className="wallet-balance">{billetera ? `$${billetera.saldoTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</div>
            <div className="wallet-foot"><span>Disponible <strong>{billetera ? `$${billetera.saldoDisponible.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</strong></span><span>Custodia segura · PostgreSQL</span></div>
          </div>

          <section className="panel wallet-breakdown">
            <div className="panel-header"><div><h2 className="section-title">Distribución de fondos</h2><p className="section-subtitle">La garantía se libera al superar una oferta o cerrar el flujo.</p></div><span className="badge">SAGA</span></div>
            <div className="panel-body">
              <div className="balance-legend"><span>Garantía retenida</span><strong>{billetera ? `$${billetera.saldoRetenido.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</strong></div>
              <div className="balance-track" aria-label={`${porcentajeRetenido.toFixed(0)}% del saldo retenido`}><span style={{ width: `${porcentajeRetenido}%` }} /></div>
              <div className="balance-legend"><span>{porcentajeRetenido.toFixed(0)}% retenido</span><span>{(100 - porcentajeRetenido).toFixed(0)}% libre</span></div>
            </div>
          </section>
        </div>

        <aside className="panel deposit-panel">
          <div className="panel-header"><div><h2 className="section-title">Agregar fondos</h2><p className="section-subtitle">Recarga manual de la cuenta de demostración.</p></div><div className="audit-watermark"><Icono nombre="billetera" width={21} height={21} /></div></div>
          <div className="panel-body">
            <form onSubmit={depositar}>
              <label className="field">Monto del depósito<input name="monto" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
              <div className="deposit-hint"><span>Moneda</span><strong>USD · simulación</strong></div>
              <div className="form-actions"><button className="button" type="submit">Registrar depósito <Icono nombre="flecha" width={15} height={15} /></button></div>
            </form>
            <hr className="subtle-rule" />
            <div className="deposit-note"><strong>Garantía por puja</strong><p>El sistema retiene el porcentaje configurado al registrar una oferta y refleja el cambio en el saldo disponible.</p></div>
          </div>
        </aside>
      </div>
    </section>
  );
}
