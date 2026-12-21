import { FormEvent, useCallback, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { SelectorBuscable, type OpcionSelector } from '../../compartido/SelectorBuscable';
import { leerUsuarioSesion, puedeComprar, puedeVender } from '../../compartido/sesion';

interface BienResumen {
  id: string;
  titulo: string;
  categoria: string;
  propietarioId: string;
  estado: string;
}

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

type FiltroSubastas = 'ACTIVAS' | 'CERRADAS' | 'TODAS';

function tiempoRestante(fecha: string, ahora: number): string {
  const restante = Math.max(0, new Date(fecha).getTime() - ahora);
  const minutos = Math.floor(restante / 60000);
  const segundos = Math.floor((restante % 60000) / 1000);
  return `${minutos}:${segundos.toString().padStart(2, '0')}`;
}

export function VistaSalaSubastas() {
  const [subastas, establecerSubastas] = useState<SubastaResumen[]>([]);
  const [bienesDisponibles, establecerBienesDisponibles] = useState<BienResumen[]>([]);
  const [bienSeleccionadoId, establecerBienSeleccionadoId] = useState('');
  const [usuario] = useState(leerUsuarioSesion);
  const [ahora, establecerAhora] = useState(Date.now());
  const [filtroSubastas, establecerFiltroSubastas] = useState<FiltroSubastas>('ACTIVAS');
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');
  const [mostrarFormulario, establecerMostrarFormulario] = useState(false);

  async function cargarSubastas() {
    const lista = await consultarApiRest<SubastaResumen[]>('/api/v1/subastas');
    establecerSubastas(lista);
  }

  const cargarBienesDisponibles = useCallback(async () => {
    if (!usuario || !puedeVender(usuario)) {
      establecerBienesDisponibles([]);
      return;
    }
    const lista = await consultarApiRest<BienResumen[]>('/api/v1/bienes');
    establecerBienesDisponibles(lista.filter((bien) =>
      bien.propietarioId === usuario.id && bien.estado === 'DISPONIBLE'
    ));
  }, [usuario]);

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

  useEffect(() => {
    if (mostrarFormulario) {
      cargarBienesDisponibles().catch((e: Error) => establecerError(e.message));
    }
  }, [mostrarFormulario, cargarBienesDisponibles]);

  async function crearSubasta(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const bien = bienesDisponibles.find((item) => item.id === bienSeleccionadoId);
    if (!bien) {
      establecerError('Selecciona uno de tus bienes disponibles para crear la subasta.');
      return;
    }
    establecerError('');
    establecerMensaje('');
    try {
      await consultarApiRest('/api/v1/subastas', {
        method: 'POST',
        body: JSON.stringify({
          bienId: bien.id,
          tituloBien: bien.titulo,
          vendedorId: usuario.id,
          precioBase: Number(datos.get('precioBase')),
          precioReserva: Number(datos.get('precioReserva')),
          incrementoMinimo: Number(datos.get('incrementoMinimo')),
          fechaCierre: new Date(String(datos.get('fechaCierre'))).toISOString()
        })
      });
      formulario.reset();
      establecerBienSeleccionadoId('');
      establecerMostrarFormulario(false);
      establecerMensaje('Subasta creada correctamente.');
      await cargarSubastas();
      await cargarBienesDisponibles();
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

  const subastasActivas = subastas.filter((subasta) =>
    subasta.estado === 'ACTIVA' && new Date(subasta.fechaCierre).getTime() > ahora
  );
  const subastasFinalizadas = subastas.length - subastasActivas.length;
  const idsSubastasActivas = new Set(subastasActivas.map((subasta) => subasta.id));
  const subastasVisibles = filtroSubastas === 'ACTIVAS'
    ? subastasActivas
    : filtroSubastas === 'CERRADAS'
      ? subastas.filter((subasta) => !idsSubastasActivas.has(subasta.id))
      : subastas;
  const opcionesBienes: OpcionSelector[] = bienesDisponibles.map((bien) => ({
    valor: bien.id,
    titulo: bien.titulo,
    detalle: `${bien.categoria} · ${bien.id}`
  }));
  const bienSeleccionado = bienesDisponibles.find((bien) => bien.id === bienSeleccionadoId);

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Pujas en curso · MS-02</div>
          <h1 className="page-title">Sala de subastas</h1>
          <p className="page-description">Seguimiento en vivo de ofertas, cierres y agentes de puja automática.</p>
        </div>
        {puedeVender(usuario) && <button className="button accent" type="button" onClick={() => establecerMostrarFormulario(!mostrarFormulario)}>{mostrarFormulario ? 'Cancelar' : '＋ Crear subasta'}</button>}
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}
      {!usuario && <p className="notice" role="status">Inicia sesión para participar en la sala de subastas.</p>}
      {usuario && !puedeVender(usuario) && <p className="notice role-hint" role="status">Tu rol de comprador puede pujar. Para crear subastas necesitas un perfil vendedor.</p>}

      <div className="metrics-row">
        <div className="metric"><span className="metric-label">Subastas activas</span><div className="metric-value">{subastasActivas.length.toString().padStart(2, '0')}</div><span className="metric-note">Actualización automática cada 3 s</span><span className="metric-mark"><span className="sidebar-dot" /></span></div>
        <div className="metric"><span className="metric-label">En seguimiento</span><div className="metric-value">{subastas.length.toString().padStart(2, '0')}</div><span className="metric-note">Subastas registradas</span></div>
        <div className="metric"><span className="metric-label">Cerradas / pausadas</span><div className="metric-value">{subastasFinalizadas.toString().padStart(2, '0')}</div><span className="metric-note">Fuera de puja activa</span></div>
      </div>

      {mostrarFormulario && puedeVender(usuario) && usuario && (
        <section className="panel create-auction-panel">
          <div className="panel-header"><div><h2 className="section-title">Nueva subasta</h2><p className="section-subtitle">Vincula un bien publicado y define sus condiciones.</p></div><span className="badge">PUBLICACIÓN</span></div>
          <div className="panel-body">
            <form onSubmit={crearSubasta}>
              <div className="form-grid">
                <SelectorBuscable
                  className="full"
                  etiqueta="Selecciona uno de tus bienes disponibles"
                  nombre="bienId"
                  valor={bienSeleccionadoId}
                  opciones={opcionesBienes}
                  onChange={establecerBienSeleccionadoId}
                  placeholder="Buscar por título, categoría o ID..."
                  mensajeVacio="No tienes bienes disponibles para subastar."
                />
                {bienSeleccionado && (
                  <div className="notice role-hint full">
                    Bien seleccionado: {bienSeleccionado.titulo} · {bienSeleccionado.categoria}
                  </div>
                )}
                <label className="field">Precio base<input name="precioBase" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Precio de reserva<input name="precioReserva" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Incremento mínimo<input name="incrementoMinimo" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                <label className="field">Fecha y hora de cierre<input name="fechaCierre" type="datetime-local" required /></label>
              </div>
              <div className="form-actions"><button className="button" type="submit" disabled={!bienSeleccionado}>Publicar subasta <Icono nombre="flecha" width={15} height={15} /></button></div>
            </form>
          </div>
        </section>
      )}

      <div className="section-toolbar">
        <div><h2 className="section-title">Subastas en sala</h2><p className="section-subtitle">Los últimos 30 segundos activan una extensión automática de 30 segundos.</p></div>
        <div className="auction-filter-tabs" role="group" aria-label="Filtrar subastas">
          <button
            className={filtroSubastas === 'ACTIVAS' ? 'active' : ''}
            type="button"
            aria-pressed={filtroSubastas === 'ACTIVAS'}
            onClick={() => establecerFiltroSubastas('ACTIVAS')}
          >
            Activas <span>{subastasActivas.length}</span>
          </button>
          <button
            className={filtroSubastas === 'CERRADAS' ? 'active' : ''}
            type="button"
            aria-pressed={filtroSubastas === 'CERRADAS'}
            onClick={() => establecerFiltroSubastas('CERRADAS')}
          >
            Cerradas / pausadas <span>{subastasFinalizadas}</span>
          </button>
          <button
            className={filtroSubastas === 'TODAS' ? 'active' : ''}
            type="button"
            aria-pressed={filtroSubastas === 'TODAS'}
            onClick={() => establecerFiltroSubastas('TODAS')}
          >
            Todas <span>{subastas.length}</span>
          </button>
        </div>
      </div>
      {subastasVisibles.length === 0 ? (
        <div className="panel empty-state"><div><Icono nombre="subastas" width={27} height={27} /><strong>
          {filtroSubastas === 'ACTIVAS'
            ? 'No hay subastas activas'
            : filtroSubastas === 'CERRADAS'
              ? 'No hay subastas cerradas o pausadas'
              : 'Aún no hay lotes en sala'}
        </strong><p>
          {filtroSubastas === 'ACTIVAS'
            ? 'Las subastas activas aparecerán aquí al publicarse.'
            : filtroSubastas === 'CERRADAS'
              ? 'Las subastas que terminaron o fueron pausadas aparecerán aquí.'
              : 'Las nuevas subastas aparecerán aquí al publicarse.'}
        </p></div></div>
      ) : (
        <div className="auction-grid">
          {subastasVisibles.map((subasta) => {
            const minInicial = subasta.pujaActual === null ? subasta.precioBase : subasta.pujaActual + subasta.incrementoMinimo;
            const activa = subasta.estado === 'ACTIVA' && new Date(subasta.fechaCierre).getTime() > ahora;
            const estadoVisible = subasta.estado === 'ACTIVA' && !activa ? 'EXPIRADA' : subasta.estado;
            return (
              <article className="auction-card" key={subasta.id}>
                <div className="auction-card-top">
                  <div><div className="auction-kicker">LOTE · {subasta.id.slice(0, 8)}</div><h3 className="auction-name">{subasta.tituloBien}</h3></div>
                  <span className={`badge ${activa ? '' : 'neutral'}`}>{estadoVisible}</span>
                </div>
                <div className="auction-data">
                  <div><span>Puja actual</span><strong>{subasta.pujaActual === null ? 'Sin ofertas' : `$${subasta.pujaActual.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`}</strong></div>
                  <div><span>Precio base</span><strong>${subasta.precioBase.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</strong></div>
                </div>
                <div className="auction-actions">
                  {puedeComprar(usuario) && activa ? (
                    <>
                      <form onSubmit={(evento) => realizarPuja(evento, subasta)}>
                        <label className="field">Tu oferta · mínimo ${minInicial.toFixed(2)}<input name="monto" type="number" min={minInicial} step="0.01" placeholder={minInicial.toFixed(2)} required /></label>
                        <button className="button" type="submit">Pujar <Icono nombre="flecha" width={14} height={14} /></button>
                      </form>
                    </>
                  ) : <div className="auction-foot"><span>Vendedor · {subasta.vendedorId}</span><span>{activa ? 'Solo lectura para este rol' : estadoVisible === 'EXPIRADA' ? 'El plazo terminó' : 'Subasta cerrada'}</span></div>}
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
