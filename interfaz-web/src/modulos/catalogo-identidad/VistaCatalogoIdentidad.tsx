import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';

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

  const bienesDisponibles = bienes.filter((bien) => bien.estado === 'DISPONIBLE').length;
  const tasacionTotal = bienes.reduce((total, bien) => total + bien.tasacionBase, 0);
  const imagenesBienes = [
    'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=240&q=80',
    'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=240&q=80',
    'https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=240&q=80'
  ];

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Mercado verificado · MS-01</div>
          <h1 className="page-title">Catálogo de bienes</h1>
          <p className="page-description">Explora piezas publicadas y administra la identidad de tu cuenta desde un solo lugar.</p>
        </div>
        {usuario && <button className="button secondary" type="button" onClick={cerrarSesion}><Icono nombre="salir" width={16} height={16} /> Cerrar sesión</button>}
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className="notice" role="status">{mensaje}</p>}

      <div className="metrics-row">
        <div className="metric"><span className="metric-label">Piezas en catálogo</span><div className="metric-value">{bienes.length.toString().padStart(2, '0')}</div><span className="metric-note">Inventario publicado</span></div>
        <div className="metric"><span className="metric-label">Disponibles</span><div className="metric-value">{bienesDisponibles.toString().padStart(2, '0')}</div><span className="metric-note">Listas para subasta</span></div>
        <div className="metric"><span className="metric-label">Tasación acumulada</span><div className="metric-value">${tasacionTotal.toLocaleString('es-MX', { maximumFractionDigits: 0 })}</div><span className="metric-note">Valor base registrado</span></div>
      </div>

      <div className="catalog-layout">
        <section className="panel">
          <div className="panel-header">
            <div><h2 className="section-title">Inventario publicado</h2><p className="section-subtitle">Activos y estado de cada pieza</p></div>
            <button className="icon-button" type="button" aria-label="Buscar en el catálogo"><Icono nombre="buscar" width={17} height={17} /></button>
          </div>
          {bienes.length === 0 ? (
            <div className="empty-state"><div><Icono nombre="catalogo" width={25} height={25} /><strong>El catálogo está tomando forma</strong><p>Los bienes publicados aparecerán aquí.</p></div></div>
          ) : (
            <div className="item-list">
              {bienes.map((bien, indice) => (
                <article className="item-row" key={bien.id}>
                  <div className="item-art"><img src={imagenesBienes[indice % imagenesBienes.length]} alt="" loading="lazy" onError={(evento) => { evento.currentTarget.style.visibility = 'hidden'; }} /></div>
                  <div>
                    <h3 className="item-title">{bien.titulo}</h3>
                    <p className="item-meta">{bien.categoria} · {bien.condicion} · Ref. {bien.id.slice(0, 8)}</p>
                    <p className="item-description">{bien.descripcion}</p>
                  </div>
                  <div className="item-price"><strong>${bien.tasacionBase.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</strong><span className={`badge ${bien.estado === 'DISPONIBLE' ? '' : 'neutral'}`}>{bien.estado}</span></div>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="panel">
          <div className="panel-header">
            <div><h2 className="section-title">{usuario ? 'Tu espacio' : 'Acceso de cuenta'}</h2><p className="section-subtitle">{usuario ? 'Publica y gestiona bienes' : 'Identidad segura para operar'}</p></div>
            <span className="badge">MS-01</span>
          </div>
          <div className="panel-body">
            {usuario ? (
              <>
                <div className="profile-strip"><div><div className="profile-name">{usuario.nombre}</div><div className="item-meta">{usuario.correo}</div></div><span className="badge">{usuario.rol}</span></div>
                <hr className="subtle-rule" />
                <form onSubmit={publicarBien}>
                  <div className="form-grid">
                    <label className="field full">Título del bien<input name="titulo" placeholder="Ej. Reloj de colección" required maxLength={120} /></label>
                    <label className="field">Categoría<input name="categoria" placeholder="Relojes" required maxLength={60} /></label>
                    <label className="field">Condición<select name="condicion" required defaultValue="NUEVO"><option value="NUEVO">Nuevo</option><option value="SEMINUEVO">Seminuevo</option><option value="COLECCION">Colección</option></select></label>
                    <label className="field full">Tasación base<input name="tasacionBase" type="number" min="0.01" step="0.01" placeholder="0.00" required /></label>
                    <label className="field full">Descripción<textarea name="descripcion" placeholder="Procedencia, estado y detalles relevantes" required maxLength={1000} /></label>
                  </div>
                  <div className="form-actions"><button className="button" type="submit">Publicar bien <Icono nombre="flecha" width={15} height={15} /></button></div>
                </form>
              </>
            ) : (
              <>
                <div className="auth-switch" role="group" aria-label="Modo de acceso">
                  <button className={!modoRegistro ? 'active' : ''} type="button" onClick={() => establecerModoRegistro(false)}>Ingresar</button>
                  <button className={modoRegistro ? 'active' : ''} type="button" onClick={() => establecerModoRegistro(true)}>Crear cuenta</button>
                </div>
                <form className="auth-form" onSubmit={autenticar}>
                  <div className="form-grid">
                    {modoRegistro && <>
                      <label className="field full">Nombre completo<input name="nombre" placeholder="Tu nombre" required maxLength={100} /></label>
                      <label className="field full">Tipo de cuenta<select name="rol" defaultValue="COMPRADOR"><option value="COMPRADOR">Comprador</option><option value="VENDEDOR">Vendedor</option><option value="AMBOS">Comprador y vendedor</option></select></label>
                    </>}
                    <label className="field full">Correo electrónico<input name="correo" type="email" placeholder="nombre@correo.com" required autoComplete="email" /></label>
                    <label className="field full">Contraseña<input name="contrasena" type="password" placeholder="Mínimo 8 caracteres" minLength={8} required autoComplete={modoRegistro ? 'new-password' : 'current-password'} /></label>
                  </div>
                  <div className="form-actions"><button className="button" type="submit">{modoRegistro ? 'Crear cuenta' : 'Ingresar'} <Icono nombre="flecha" width={15} height={15} /></button></div>
                </form>
                <p className="section-subtitle" style={{ marginTop: 16 }}>Tu sesión habilita publicación, pujas y gestión de garantías.</p>
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
