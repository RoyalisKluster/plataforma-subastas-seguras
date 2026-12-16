import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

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

  return (
    <section>
      <h2>Sala de Subastas y Agentes de Autopuja</h2>
      <p>Las pujas en los ultimos 30 segundos extienden el cierre automaticamente otros 30 segundos.</p>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}

      {usuario && (
        <form onSubmit={crearSubasta}>
          <h3>Crear subasta para un bien publicado</h3>
          <label>ID del bien <input name="bienId" required /></label>{' '}
          <label>Titulo <input name="tituloBien" required maxLength={120} /></label>{' '}
          <label>Precio base
            <input name="precioBase" type="number" min="0.01" step="0.01" required />
          </label>{' '}
          <label>Precio de reserva
            <input name="precioReserva" type="number" min="0.01" step="0.01" required />
          </label>{' '}
          <label>Incremento minimo
            <input name="incrementoMinimo" type="number" min="0.01" step="0.01" required />
          </label>{' '}
          <label>Cierre <input name="fechaCierre" type="datetime-local" required /></label>{' '}
          <button type="submit">Crear subasta</button>
        </form>
      )}

      <h3>Subastas activas</h3>
      {subastas.length === 0 ? <p>No hay subastas disponibles.</p> : (
        <ul>
          {subastas.map((subasta) => {
            const minInicial = subasta.pujaActual === null ? subasta.precioBase : subasta.pujaActual + subasta.incrementoMinimo;
            return (
              <li key={subasta.id} style={{ marginBottom: '1.5rem' }}>
                <strong>{subasta.tituloBien}</strong> — Base: ${subasta.precioBase} | Puja actual:{' '}
                {subasta.pujaActual === null ? 'Sin pujas' : `$${subasta.pujaActual}`} | Cierre en:{' '}
                <time>{tiempoRestante(subasta.fechaCierre, ahora)}</time> | Estado: <code>{subasta.estado}</code>
                {usuario && subasta.estado === 'ACTIVA' && <>
                  <form onSubmit={(evento) => realizarPuja(evento, subasta)}>
                    <label>Tu puja (minimo ${minInicial.toFixed(2)})
                      <input name="monto" type="number" min={minInicial} step="0.01" required />
                    </label>{' '}
                    <button type="submit">Pujar</button>
                  </form>
                  <details>
                    <summary>Configurar agente de autopuja</summary>
                    <form onSubmit={(evento) => configurarAutopuja(evento, subasta)}>
                      <label>Tope maximo secreto
                        <input name="montoMaximoSecreto" type="number" min={minInicial} step="0.01" required />
                      </label>{' '}
                      <label>Incremento por paso
                        <input name="incrementoPaso" type="number" min="0.01" step="0.01" required />
                      </label>{' '}
                      <button type="submit">Guardar agente</button>
                    </form>
                  </details>
                </>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
