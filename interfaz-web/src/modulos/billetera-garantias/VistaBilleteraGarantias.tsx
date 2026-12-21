import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { leerUsuarioSesion, puedeComprar } from '../../compartido/sesion';

interface BilleteraResumen {
  usuarioId: string;
  saldoTotal: number;
  saldoRetenido: number;
  saldoDisponible: number;
}

interface RetencionResumen {
  retencionId: string;
  subastaId: string;
  montoPuja: number;
  montoRetenido: number;
  estado: string;
  motivo: string;
}

export function VistaBilleteraGarantias() {
  const [usuario] = useState(leerUsuarioSesion);
  const [billetera, establecerBilletera] = useState<BilleteraResumen | null>(null);
  const [retenciones, establecerRetenciones] = useState<RetencionResumen[]>([]);
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');

  async function cargarDatos(): Promise<void> {
    if (!usuario) return;
    const usuarioId = encodeURIComponent(usuario.id);
    const [resumen, movimientos] = await Promise.all([
      consultarApiRest<BilleteraResumen>(`/api/v1/billeteras/${usuarioId}`),
      consultarApiRest<RetencionResumen[]>(`/api/v1/garantias/usuario/${usuarioId}`)
    ]);
    establecerBilletera(resumen);
    establecerRetenciones(movimientos);
  }

  useEffect(() => {
    if (!usuario) return;
    cargarDatos().catch((e: Error) => establecerError(e.message));
  }, [usuario?.id]);

  async function depositar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario || !puedeComprar(usuario)) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest(`/api/v1/billeteras/${encodeURIComponent(usuario.id)}/depositos`, {
        method: 'POST',
        body: JSON.stringify({
          monto: Number(datos.get('monto')),
          referencia: `recarga-${crypto.randomUUID()}`
        })
      });
      await cargarDatos();
      formulario.reset();
      establecerMensaje('El depósito fue registrado en tu billetera.');
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  const porcentajeRetenido = billetera && billetera.saldoTotal > 0
    ? Math.min(100, (billetera.saldoRetenido / billetera.saldoTotal) * 100)
    : 0;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Custodia y fondos · MS-03</div>
          <h1 className="page-title">Billetera y garantías</h1>
          <p className="page-description">Fondos y garantías vinculados exclusivamente a tu cuenta autenticada.</p>
        </div>
        <span className="badge dark">ESCROW ACTIVO</span>
      </div>

      {!usuario && <p className="notice" role="status">Inicia sesión desde Catálogo para consultar tu billetera.</p>}
      {error && <p className="notice error" role="alert">Aviso de conexión: {error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      {usuario && (
        <>
          <div className="split-layout wallet-layout">
            <div>
              <div className="wallet-hero">
                <div className="wallet-label">Saldo total · {usuario.nombre} · {billetera?.usuarioId ?? usuario.id}</div>
                <div className="wallet-balance">{billetera ? `$${billetera.saldoTotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</div>
                <div className="wallet-foot"><span>Disponible <strong>{billetera ? `$${billetera.saldoDisponible.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</strong></span><span>Custodia segura · PostgreSQL</span></div>
              </div>

              <section className="panel wallet-breakdown">
                <div className="panel-header"><div><h2 className="section-title">Distribución de fondos</h2><p className="section-subtitle">Las garantías se liberan cuando tu oferta es superada o se cierra la subasta.</p></div><span className="badge">SAGA</span></div>
                <div className="panel-body">
                  <div className="balance-legend"><span>Garantía retenida</span><strong>{billetera ? `$${billetera.saldoRetenido.toLocaleString('es-MX', { minimumFractionDigits: 2 })}` : '—'}</strong></div>
                  <div className="balance-track" aria-label={`${porcentajeRetenido.toFixed(0)}% del saldo retenido`}><span style={{ width: `${porcentajeRetenido}%` }} /></div>
                  <div className="balance-legend"><span>{porcentajeRetenido.toFixed(0)}% retenido</span><span>{(100 - porcentajeRetenido).toFixed(0)}% libre</span></div>
                </div>
              </section>
            </div>

            <aside className="panel deposit-panel">
              <div className="panel-header"><div><h2 className="section-title">Agregar fondos</h2><p className="section-subtitle">Depósito simulado asociado a tu usuario.</p></div><div className="audit-watermark"><Icono nombre="billetera" width={21} height={21} /></div></div>
              <div className="panel-body">
                {puedeComprar(usuario) ? (
                  <form onSubmit={depositar}>
                    <label className="field">Monto del depósito<input name="monto" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                    <div className="deposit-hint"><span>Moneda</span><strong>USD · simulación</strong></div>
                    <div className="form-actions"><button className="button" type="submit">Registrar depósito <Icono nombre="flecha" width={15} height={15} /></button></div>
                  </form>
                ) : (
                  <p className="section-subtitle role-hint">Tu rol de vendedor puede consultar esta billetera. Para depositar fondos y participar como comprador necesitas el rol COMPRADOR o AMBOS.</p>
                )}
                <hr className="subtle-rule" />
                <div className="deposit-note"><strong>Garantía por puja</strong><p>El sistema retiene el porcentaje configurado al registrar una oferta y refleja el cambio en el saldo disponible.</p></div>
              </div>
            </aside>
          </div>

          <section className="panel retention-panel">
            <div className="panel-header"><div><h2 className="section-title">Retenciones de tu cuenta</h2><p className="section-subtitle">Garantías asociadas a tus pujas.</p></div><span className="badge">{retenciones.length} movimientos</span></div>
            {retenciones.length === 0 ? (
              <div className="empty-state"><div><strong>No tienes garantías retenidas</strong><p>Al participar en una subasta, tus retenciones aparecerán aquí.</p></div></div>
            ) : (
              <div className="alert-list">
                {retenciones.map((retencion) => (
                  <article className="alert-row" key={retencion.retencionId}>
                    <div className="risk-score"><Icono nombre="billetera" width={16} height={16} /></div>
                    <div><h3 className="alert-title">Subasta {retencion.subastaId}</h3><div className="item-meta">{retencion.motivo}</div></div>
                    <span className={`badge ${retencion.estado === 'RETENIDO' ? 'warning' : 'neutral'}`}>{retencion.estado} · ${retencion.montoRetenido.toFixed(2)}</span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
