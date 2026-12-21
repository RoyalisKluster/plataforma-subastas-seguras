import { FormEvent, useCallback, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { SelectorBuscable, type OpcionSelector } from '../../compartido/SelectorBuscable';
import { leerUsuarioSesion, puedeComprar } from '../../compartido/sesion';
import { listarSubastasActivas, type SubastaSeleccionable } from '../../compartido/subastas';

interface AgenteAutopuja {
  id: string;
  usuarioId: string;
  subastaId: string;
  incrementoPaso: number;
  estado: string;
  ultimaPujaEmitida: number;
}

export function VistaAutopuja() {
  const [usuario] = useState(leerUsuarioSesion);
  const [agentes, establecerAgentes] = useState<AgenteAutopuja[]>([]);
  const [subastasActivas, establecerSubastasActivas] = useState<SubastaSeleccionable[]>([]);
  const [subastaSeleccionadaId, establecerSubastaSeleccionadaId] = useState('');
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');

  const cargarAgentes = useCallback(async () => {
    if (!usuario) return;
    const lista = await consultarApiRest<AgenteAutopuja[]>(
      `/api/v1/autopujas?usuarioId=${encodeURIComponent(usuario.id)}`
    );
    establecerAgentes(lista);
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    cargarAgentes().catch((e: Error) => establecerError(e.message));
  }, [cargarAgentes, usuario]);

  useEffect(() => {
    if (!usuario || !puedeComprar(usuario)) return;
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

  async function configurarAgente(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario || !puedeComprar(usuario)) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest('/api/v1/autopujas', {
        method: 'POST',
        body: JSON.stringify({
          usuarioId: usuario.id,
          subastaId: String(datos.get('subastaId')).trim(),
          montoMaximoSecreto: Number(datos.get('montoMaximoSecreto')),
          incrementoPaso: Number(datos.get('incrementoPaso'))
        })
      });
      await cargarAgentes();
      formulario.reset();
      establecerSubastaSeleccionadaId('');
      establecerMensaje('Agente de autopuja configurado para tu cuenta.');
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  const opcionesSubastas: OpcionSelector[] = subastasActivas.map((subasta) => ({
    valor: subasta.id,
    titulo: subasta.tituloBien,
    detalle: `${subasta.id} · cierra ${new Date(subasta.fechaCierre).toLocaleString()}`
  }));

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Ofertas automatizadas · MS-04</div>
          <h1 className="page-title">Agentes de autopuja</h1>
          <p className="page-description">Define un límite y un incremento para pujar automáticamente en tu nombre.</p>
        </div>
        <span className="badge dark"><Icono nombre="autopuja" width={14} height={14} /> PROXY BIDDING</span>
      </div>

      {!usuario && <p className="notice" role="status">Inicia sesión con un rol comprador para administrar tus agentes.</p>}
      {usuario && !puedeComprar(usuario) && <p className="notice role-hint" role="status">Los agentes de autopuja están disponibles para COMPRADOR y AMBOS.</p>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      {usuario && (
        <>
          {puedeComprar(usuario) && (
            <section className="panel create-auction-panel">
              <div className="panel-header"><div><h2 className="section-title">Configurar un agente</h2><p className="section-subtitle">El límite y los incrementos se mantienen privados.</p></div><span className="badge">TU CUENTA</span></div>
              <div className="panel-body">
                <form onSubmit={configurarAgente}>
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
                    <label className="field">Monto máximo secreto<input name="montoMaximoSecreto" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                    <label className="field">Incremento por paso<input name="incrementoPaso" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                  </div>
                  <div className="form-actions"><button className="button" type="submit" disabled={!subastaSeleccionadaId}>Guardar agente <Icono nombre="flecha" width={15} height={15} /></button></div>
                </form>
              </div>
            </section>
          )}

          <div className="section-toolbar">
            <div><h2 className="section-title">Tus agentes</h2><p className="section-subtitle">Agentes asociados a {usuario.nombre} · {usuario.id}</p></div>
            <button className="button secondary small" type="button" onClick={() => cargarAgentes().catch((e: Error) => establecerError(e.message))}>Actualizar</button>
          </div>
          {agentes.length === 0 ? (
            <div className="panel empty-state"><div><Icono nombre="autopuja" width={27} height={27} /><strong>No tienes agentes configurados</strong><p>Al crear uno para una subasta, aparecerá aquí.</p></div></div>
          ) : (
            <div className="auction-grid">
              {agentes.map((agente) => (
                <article className="auction-card" key={agente.id}>
                  <div className="auction-card-top">
                    <div><div className="auction-kicker">AGENTE · {agente.id.slice(0, 8)}</div><h3 className="auction-name">Subasta {agente.subastaId}</h3></div>
                    <span className={`badge ${agente.estado === 'ACTIVO' ? '' : 'neutral'}`}>{agente.estado}</span>
                  </div>
                  <div className="auction-data">
                    <div><span>Incremento por paso</span><strong>${agente.incrementoPaso.toFixed(2)}</strong></div>
                    <div><span>Última puja emitida</span><strong>${agente.ultimaPujaEmitida.toFixed(2)}</strong></div>
                  </div>
                  <div className="auction-foot"><span>Propietario</span><span>{usuario.nombre}</span></div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
