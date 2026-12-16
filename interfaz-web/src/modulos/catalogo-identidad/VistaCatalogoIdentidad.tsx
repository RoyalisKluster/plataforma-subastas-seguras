import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';

interface BienResumen {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  condicion: string;
  tasacionBase: number;
  propietarioId: string;
  estado: string;
}

interface UsuarioSesion {
  id: string;
  nombre: string;
  correo: string;
  rol: string;
}

interface RespuestaAutenticacion {
  token: string;
  usuario: UsuarioSesion;
}

const leerSesion = (): UsuarioSesion | null => {
  const usuario = sessionStorage.getItem('usuario');
  return usuario ? JSON.parse(usuario) as UsuarioSesion : null;
};

export function VistaCatalogoIdentidad() {
  const [bienes, establecerBienes] = useState<BienResumen[]>([]);
  const [usuario, establecerUsuario] = useState<UsuarioSesion | null>(leerSesion);
  const [modoRegistro, establecerModoRegistro] = useState(false);
  const [mensaje, establecerMensaje] = useState('');
  const [error, establecerError] = useState('');

  const cargarBienes = () => consultarApiRest<BienResumen[]>('/api/v1/bienes').then(establecerBienes);

  useEffect(() => {
    cargarBienes().catch((e: Error) => establecerError(e.message));
  }, []);

  async function autenticar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    establecerError('');
    establecerMensaje('');
    const datos = new FormData(evento.currentTarget);
    try {
      const resultado = await consultarApiRest<RespuestaAutenticacion>(
        `/api/v1/autenticacion/${modoRegistro ? 'registro' : 'ingreso'}`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(modoRegistro ? { nombre: datos.get('nombre'), rol: datos.get('rol') } : {}),
            correo: datos.get('correo'),
            contrasena: datos.get('contrasena')
          })
        }
      );
      sessionStorage.setItem('token', resultado.token);
      sessionStorage.setItem('usuario', JSON.stringify(resultado.usuario));
      establecerUsuario(resultado.usuario);
      establecerMensaje(`Sesion iniciada como ${resultado.usuario.nombre}.`);
      formulario.reset();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  async function publicarBien(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!usuario) return;
    const formulario = evento.currentTarget;
    establecerError('');
    establecerMensaje('');
    const datos = new FormData(evento.currentTarget);
    try {
      await consultarApiRest('/api/v1/bienes', {
        method: 'POST',
        body: JSON.stringify({
          titulo: datos.get('titulo'),
          descripcion: datos.get('descripcion'),
          categoria: datos.get('categoria'),
          condicion: datos.get('condicion'),
          tasacionBase: Number(datos.get('tasacionBase')),
          propietarioId: usuario.id
        })
      });
      formulario.reset();
      establecerMensaje('Bien publicado correctamente.');
      await cargarBienes();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  function cerrarSesion() {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('usuario');
    establecerUsuario(null);
    establecerMensaje('Sesion cerrada.');
  }

  return (
    <section>
      <h2>Catálogo de Bienes e Identidad (MS-1: NestJS)</h2>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}

      {usuario ? (
        <div>
          <p>Sesion: <strong>{usuario.nombre}</strong> ({usuario.rol})</p>
          <button type="button" onClick={cerrarSesion}>Cerrar sesion</button>
          <h3>Publicar bien fisico</h3>
          <form onSubmit={publicarBien}>
            <label>Titulo <input name="titulo" required maxLength={120} /></label>{' '}
            <label>Categoria <input name="categoria" required maxLength={60} /></label>{' '}
            <label>Condicion
              <select name="condicion" required defaultValue="NUEVO">
                <option value="NUEVO">Nuevo</option>
                <option value="SEMINUEVO">Seminuevo</option>
                <option value="COLECCION">Coleccion</option>
              </select>
            </label>{' '}
            <label>Tasacion base
              <input name="tasacionBase" type="number" min="0.01" step="0.01" required />
            </label>
            <br />
            <label>Descripcion <textarea name="descripcion" required maxLength={1000} /></label>
            <br />
            <button type="submit">Publicar bien</button>
          </form>
        </div>
      ) : (
        <div>
          <h3>{modoRegistro ? 'Crear cuenta' : 'Ingresar'}</h3>
          <form onSubmit={autenticar}>
            {modoRegistro && <>
              <label>Nombre <input name="nombre" required maxLength={100} /></label>{' '}
              <label>Tipo de cuenta
                <select name="rol" defaultValue="COMPRADOR">
                  <option value="COMPRADOR">Comprador</option>
                  <option value="VENDEDOR">Vendedor</option>
                  <option value="AMBOS">Comprador y vendedor</option>
                </select>
              </label>{' '}
            </>}
            <label>Correo <input name="correo" type="email" required autoComplete="email" /></label>{' '}
            <label>Contrasena
              <input name="contrasena" type="password" minLength={8} required autoComplete={modoRegistro ? 'new-password' : 'current-password'} />
            </label>{' '}
            <button type="submit">{modoRegistro ? 'Registrarse' : 'Ingresar'}</button>
          </form>
          <button type="button" onClick={() => establecerModoRegistro(!modoRegistro)}>
            {modoRegistro ? 'Ya tengo cuenta' : 'Crear cuenta'}
          </button>
        </div>
      )}

      <h3>Bienes publicados</h3>
      {bienes.length === 0 ? <p>No hay bienes publicados.</p> : (
        <ul>
          {bienes.map((bien) => (
            <li key={bien.id} style={{ marginBottom: '0.75rem' }}>
              <strong>{bien.titulo}</strong> ({bien.categoria} - {bien.condicion}) — Tasacion: ${bien.tasacionBase} — Estado:{' '}
              <code>{bien.estado}</code>
              <p>{bien.descripcion}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
