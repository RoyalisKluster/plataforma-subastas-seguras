import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';

interface SubastaResumen {
  id: string;
  bienId: string;
  tituloBien: string;
  vendedorId: string;
  precioBase: number;
  precioReserva: number;
  incrementoMinimo: number;
  pujaActual: number | null;
  postorLiderId: string | null;
  fechaCierre: string;
  estado: string;
}

interface UsuarioSesion {
  id: string;
  nombre: string;
}

const leerUsuario = (): UsuarioSesion | null => {
  const usuario = sessionStorage.getItem('usuario');
  return usuario ? JSON.parse(usuario) as UsuarioSesion : null;
};

function tiempoRestante(fecha: string, ahora: number): string {
  const restante = Math.max(0, new Date(fecha).getTime() - ahora);
  const minutos = Math.floor(restante / 60000);
  const segundos = Math.floor((restante % 60000) / 1000);
  return `${minutos}:${segundos.toString().padStart(2, '0')}`;
}

export function VistaSalaSubastas() {
  const [subastas, establecerSubastas] = useState<SubastaResumen[]>([]);
  const [usuario] = useState<UsuarioSesion | null>(leerUsuario);
  const [ahora, establecerAhora] = useState(Date.now());
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');
  const [mostrarFormulario, establecerMostrarFormulario] = useState(false);

  async function cargarSubastas() {
    const lista = await consultarApiRest<SubastaResumen[]>('/api/v1/subastas');
    establecerSubastas(lista);
  }

  useEffect(() => {
    const actualizar = () => cargarSubastas().catch((e: Error) => establecerError(e.message));
    actualizar();
    const consulta = window.setInterval(actualizar, 3000);
    const reloj = window.setInterval(() => establecerAhora(Date.now()), 1000);
    return () => {
      window.clearInterval(consulta);
      window.clearInterval(reloj);
    };
  }, []);

  async function crearSubasta(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest('/api/v1/subastas', {
        method: 'POST',
        body: JSON.stringify({
          bienId: datos.get('bienId'),
          tituloBien: datos.get('tituloBien'),
          vendedorId: usuario.id,
          precioBase: Number(datos.get('precioBase')),
          precioReserva: Number(datos.get('precioReserva')),
          incrementoMinimo: Number(datos.get('incrementoMinimo')),
          fechaCierre: new Date(String(datos.get('fechaCierre'))).toISOString()
        })
      });
      formulario.reset();
      establecerMostrarFormulario(false);
      establecerMensaje('Subasta creada correctamente.');
      await cargarSubastas();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  async function realizarPuja(evento: FormEvent<HTMLFormElement>, subasta: SubastaResumen) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest(`/api/v1/subastas/${encodeURIComponent(subasta.id)}/pujas`, {
        method: 'POST',
        body: JSON.stringify({ postorId: usuario.id, monto: Number(datos.get('monto')), origen: 'MANUAL' })
      });
      formulario.reset();
      establecerMensaje('Puja registrada. El reloj se actualizara con la extension anti-francotirador si aplica.');
      await cargarSubastas();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  async function configurarAutopuja(evento: FormEvent<HTMLFormElement>, subasta: SubastaResumen) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest('/api/v1/autopujas', {
        method: 'POST',
        body: JSON.stringify({
          usuarioId: usuario.id,
          subastaId: subasta.id,
          montoMaximoSecreto: Number(datos.get('montoMaximoSecreto')),
          incrementoPaso: Number(datos.get('incrementoPaso'))
        })
      });
      formulario.reset();
      establecerMensaje('Agente de autopuja configurado.');
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  const subastasActivas = subastas.filter((subasta) => subasta.estado === 'ACTIVA');
  const subastasFinalizadas = subastas.length - subastasActivas.length;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Pujas en curso · MS-02</div>
          <h1 className="page-title">Sala de subastas</h1>
          <p className="page-description">Seguimiento en vivo de ofertas, cierres y agentes de puja automática.</p>
        </div>
        {usuario && <button className="button accent" type="button" onClick={() => establecerMostrarFormulario(!mostrarFormulario)}>{mostrarFormulario ? 'Cancelar' : '＋ Crear subasta'}</button>}
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      <div className="metrics-row">
        <div className="metric"><span className="metric-label">Subastas activas</span><div className="metric-value">{subastasActivas.length.toString().padStart(2, '0')}</div><span className="metric-note">Actualización automática cada 3 s</span><span className="metric-mark"><span className="sidebar-dot" /></span></div>
        <div className="metric"><span className="metric-label">En seguimiento</span><div className="metric-value">{subastas.length.toString().padStart(2, '0')}</div><span className="metric-note">Subastas registradas</span></div>
        <div className="metric"><span className="metric-label">Cerradas / pausadas</span><div className="metric-value">{subastasFinalizadas.toString().padStart(2, '0')}</div><span className="metric-note">Fuera de puja activa</span></div>
      </div>

      {mostrarFormulario && usuario && (
        <section className="panel create-auction-panel">
          <div className="panel-header"><div><h2 className="section-title">Nueva subasta</h2><p className="section-subtitle">Vincula un bien publicado y define sus condiciones.</p></div><span className="badge">PUBLICACIÓN</span></div>
          <div className="panel-body">
            <form onSubmit={crearSubasta}>
              <div className="form-grid">
                <label className="field">ID del bien<input name="bienId" placeholder="ID del catálogo" required /></label>
                <label className="field">Título visible<input name="tituloBien" placeholder="Nombre de la pieza" required maxLength={120} /></label>
                <label className="field">Precio base<input name="precioBase" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Precio de reserva<input name="precioReserva" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Incremento mínimo<input name="incrementoMinimo" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Fecha y hora de cierre<input name="fechaCierre" type="datetime-local" required /></label>
              </div>
              <div className="form-actions"><button className="button" type="submit">Publicar subasta <Icono nombre="flecha" width={15} height={15} /></button></div>
            </form>
          </div>
        </section>
      )}

      <div className="section-toolbar">
        <div><h2 className="section-title">Subastas en sala</h2><p className="section-subtitle">Los últimos 30 segundos activan una extensión automática de 30 segundos.</p></div>
        <span className="status-line"><span className="sidebar-dot" /> Refresco automático</span>
      </div>
      {subastas.length === 0 ? (
        <div className="panel empty-state"><div><Icono nombre="subastas" width={27} height={27} /><strong>Aún no hay lotes en sala</strong><p>Las nuevas subastas aparecerán aquí al publicarse.</p></div></div>
      ) : (
        <div className="auction-grid">
          {subastas.map((subasta) => {
            const minInicial = subasta.pujaActual === null ? subasta.precioBase : subasta.pujaActual + subasta.incrementoMinimo;
            const activa = subasta.estado === 'ACTIVA';
            return (
              <article className="auction-card" key={subasta.id}>
                <div className="auction-card-top">
                  <div><div className="auction-kicker">LOTE · {subasta.id.slice(0, 8)}</div><h3 className="auction-name">{subasta.tituloBien}</h3></div>
                  <span className={`badge ${activa ? '' : 'neutral'}`}>{subasta.estado}</span>
                </div>
                <div className="auction-data">
                  <div><span>Puja actual</span><strong>{subasta.pujaActual === null ? 'Sin ofertas' : `$${subasta.pujaActual.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`}</strong></div>
                  <div><span>Precio base</span><strong>${subasta.precioBase.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</strong></div>
                </div>
                <div className="auction-actions">
                  {usuario && activa ? (
                    <>
                      <form onSubmit={(evento) => realizarPuja(evento, subasta)}>
                        <label className="field">Tu oferta · mínimo ${minInicial.toFixed(2)}<input name="monto" type="number" min={minInicial} step="0.01" placeholder={minInicial.toFixed(2)} required /></label>
                        <button className="button" type="submit">Pujar <Icono nombre="flecha" width={14} height={14} /></button>
                      </form>
                      <details className="proxy-details">
                        <summary>Configurar autopuja</summary>
                        <form className="form-grid proxy-form" onSubmit={(evento) => configurarAutopuja(evento, subasta)}>
                          <label className="field">Tope secreto<input name="montoMaximoSecreto" type="number" min={minInicial} step="0.01" required /></label>
                          <label className="field">Incremento por paso<input name="incrementoPaso" type="number" min="0.01" step="0.01" required /></label>
                          <button className="button secondary small" type="submit">Guardar agente</button>
                        </form>
                      </details>
                    </>
                  ) : <div className="auction-foot"><span>Vendedor · {subasta.vendedorId}</span><span>Solo lectura</span></div>}
                  <div className="auction-foot"><span>Cierre</span><time className="timer"><Icono nombre="reloj" width={14} height={14} /> {tiempoRestante(subasta.fechaCierre, ahora)}</time></div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
