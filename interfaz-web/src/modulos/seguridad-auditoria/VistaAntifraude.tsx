import { FormEvent, useCallback, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { SelectorBuscable, type OpcionSelector } from '../../compartido/SelectorBuscable';
import { leerUsuarioSesion } from '../../compartido/sesion';
import {
  listarPostoresSubasta,
  listarSubastasActivas,
  type SubastaSeleccionable
} from '../../compartido/subastas';

interface AlertaFraude {
  alertaId: string;
  subastaId: string;
  postorSospechosoId: string;
  vendedorId: string;
  puntajeRiesgo: number;
  reglasActivadas: string[];
  subastaCongelada: boolean;
  fechaDeteccion: string;
}

export function VistaAntifraude() {
  const [usuario] = useState(leerUsuarioSesion);
  const [alertas, establecerAlertas] = useState<AlertaFraude[]>([]);
  const [subastasActivas, establecerSubastasActivas] = useState<SubastaSeleccionable[]>([]);
  const [subastaSeleccionadaId, establecerSubastaSeleccionadaId] = useState('');
  const [postores, establecerPostores] = useState<string[]>([]);
  const [postorSeleccionadoId, establecerPostorSeleccionadoId] = useState('');
  const [puntajeMinimo, establecerPuntajeMinimo] = useState(30);
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');

  const cargarAlertas = useCallback(async () => {
    const lista = await consultarApiRest<AlertaFraude[]>(
      `/api/v1/antifraude/alertas?puntajeMinimo=${puntajeMinimo}`
    );
    establecerAlertas(lista);
  }, [puntajeMinimo]);

  useEffect(() => {
    cargarAlertas().catch((e: Error) => establecerError(e.message));
  }, [cargarAlertas]);

  useEffect(() => {
    if (!usuario) return;
    const actualizarSubastas = () => listarSubastasActivas()
      .then(establecerSubastasActivas)
      .catch((e: Error) => establecerError(e.message));
    actualizarSubastas();
    const intervalo = window.setInterval(actualizarSubastas, 3000);
    return () => window.clearInterval(intervalo);
  }, [usuario]);

  useEffect(() => {
    if (subastaSeleccionadaId && !subastasActivas.some((subasta) => subasta.id === subastaSeleccionadaId)) {
      establecerSubastaSeleccionadaId('');
    }
  }, [subastasActivas, subastaSeleccionadaId]);

  useEffect(() => {
    establecerPostores([]);
    establecerPostorSeleccionadoId('');
    if (!subastaSeleccionadaId) return;

    let activa = true;
    listarPostoresSubasta(subastaSeleccionadaId)
      .then((lista) => {
        if (activa) establecerPostores(lista);
      })
      .catch((e: Error) => {
        if (activa) establecerError(e.message);
      });
    return () => { activa = false; };
  }, [subastaSeleccionadaId]);

  async function reportarAlerta(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      const resultado = await consultarApiRest<AlertaFraude>('/api/v1/antifraude/alertas', {
        method: 'POST',
        body: JSON.stringify({
          subastaId: String(datos.get('subastaId')).trim(),
          postorSospechosoId: String(datos.get('postorId')).trim(),
          motivo: String(datos.get('motivo')).trim()
        })
      });
      formulario.reset();
      establecerSubastaSeleccionadaId('');
      establecerPostorSeleccionadoId('');
      establecerMensaje(`Alerta ${resultado.alertaId} registrada.`);
      await cargarAlertas();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  const opcionesSubastas: OpcionSelector[] = subastasActivas.map((subasta) => ({
    valor: subasta.id,
    titulo: subasta.tituloBien,
    detalle: `${subasta.id} · cierra ${new Date(subasta.fechaCierre).toLocaleString()}`
  }));
  const opcionesPostores: OpcionSelector[] = postores.map((postorId) => ({
    valor: postorId,
    titulo: postorId,
    detalle: 'Postor registrado en esta subasta'
  }));

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Monitoreo de riesgo · MS-05</div>
          <h1 className="page-title">Detección antifraude</h1>
          <p className="page-description">Consulta alertas por riesgo y reporta actividad sospechosa para revisión.</p>
        </div>
        <span className="badge dark"><Icono nombre="antifraude" width={14} height={14} /> SHILL BIDDING</span>
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      <div className="metrics-row">
        <div className="metric"><span className="metric-label">Alertas visibles</span><div className="metric-value">{alertas.length.toString().padStart(2, '0')}</div><span className="metric-note">Umbral seleccionado</span></div>
        <div className="metric"><span className="metric-label">Riesgo máximo</span><div className="metric-value">{alertas.length ? `${Math.max(...alertas.map((alerta) => alerta.puntajeRiesgo))}/100` : '—'}</div><span className="metric-note">Entre las alertas consultadas</span></div>
        <div className="metric"><span className="metric-label">Subastas congeladas</span><div className="metric-value">{alertas.filter((alerta) => alerta.subastaCongelada).length.toString().padStart(2, '0')}</div><span className="metric-note">Acciones preventivas activas</span></div>
      </div>

      <section className="panel alert-panel">
        <div className="panel-header">
          <div><h2 className="section-title">Alertas detectadas</h2><p className="section-subtitle">Ajusta el umbral mínimo del puntaje de riesgo.</p></div>
          <label className="field threshold-field">Riesgo mínimo
            <select value={puntajeMinimo} onChange={(evento) => establecerPuntajeMinimo(Number(evento.target.value))}>
              <option value={0}>Todas</option>
              <option value={30}>30 · Moderado</option>
              <option value={70}>70 · Alto</option>
            </select>
          </label>
        </div>
        {alertas.length === 0 ? (
          <div className="empty-state"><div><Icono nombre="antifraude" width={25} height={25} /><strong>Sin alertas para mostrar</strong><p>No se encontraron alertas sobre el umbral seleccionado.</p></div></div>
        ) : (
          <div className="alert-list">
            {alertas.map((alerta) => (
              <article className="alert-row" key={alerta.alertaId}>
                <div className="risk-score">{alerta.puntajeRiesgo}</div>
                <div>
                  <h3 className="alert-title">Actividad sospechosa · Subasta {alerta.subastaId}</h3>
                  <div className="item-meta">Postor {alerta.postorSospechosoId} · Vendedor {alerta.vendedorId}</div>
                  <div className="alert-rules">{alerta.reglasActivadas.map((regla) => <span className="badge neutral" key={regla}>{regla.replace(/_/g, ' ')}</span>)}</div>
                </div>
                <span className={`badge ${alerta.subastaCongelada ? 'warning' : 'neutral'}`}>{alerta.subastaCongelada ? 'CONGELADA' : 'REVISAR'}</span>
              </article>
            ))}
          </div>
        )}
      </section>

      {usuario ? (
        <section className="panel report-panel">
          <div className="panel-header"><div><h2 className="section-title">Reportar una actividad</h2><p className="section-subtitle">El servicio evaluará el reporte y publicará una alerta.</p></div><span className="badge">CUENTA {usuario.rol}</span></div>
          <div className="panel-body">
            <form onSubmit={reportarAlerta}>
              <div className="form-grid">
                <SelectorBuscable
                  className="full"
                  etiqueta="Subasta activa"
                  nombre="subastaId"
                  valor={subastaSeleccionadaId}
                  opciones={opcionesSubastas}
                  onChange={establecerSubastaSeleccionadaId}
                  placeholder="Buscar subasta por título o ID..."
                  mensajeVacio="No hay subastas activas disponibles."
                />
                <SelectorBuscable
                  etiqueta="Postor de la subasta"
                  nombre="postorId"
                  valor={postorSeleccionadoId}
                  opciones={opcionesPostores}
                  onChange={establecerPostorSeleccionadoId}
                  placeholder="Buscar postor por ID..."
                  mensajeVacio={subastaSeleccionadaId
                    ? 'La subasta seleccionada todavía no tiene postores.'
                    : 'Selecciona primero una subasta activa.'}
                  deshabilitado={!subastaSeleccionadaId || postores.length === 0}
                />
                <label className="field full">Motivo<input name="motivo" placeholder="Describe brevemente el motivo" required maxLength={120} /></label>
              </div>
              <div className="form-actions"><button className="button" type="submit" disabled={!subastaSeleccionadaId || !postorSeleccionadoId}>Enviar reporte <Icono nombre="flecha" width={15} height={15} /></button></div>
            </form>
          </div>
        </section>
      ) : (
        <p className="notice role-hint">Inicia sesión para enviar un reporte antifraude.</p>
      )}
    </section>
  );
}
