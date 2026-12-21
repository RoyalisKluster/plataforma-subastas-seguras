import { FormEvent, useEffect, useState } from 'react';
import { consultarApiRest } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { leerUsuarioSesion, notificarSesionActualizada, puedeVender, type UsuarioSesion } from '../../compartido/sesion';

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

interface RespuestaAutenticacion {
  token: string;
  usuario: UsuarioSesion;
}

interface ImagenCommons {
  thumbUrl: string;
  sourceUrl: string;
}

interface RespuestaBusquedaCommons {
  query?: {
    pages?: Record<string, {
      imageinfo?: Array<{
        thumburl?: string;
        descriptionurl?: string;
      }>;
    }>;
  };
}

const imagenesPorCategoria = new Map<string, Promise<ImagenCommons[]>>();
const imagenesPorBien = new Map<string, { categoria: string; imagen: ImagenCommons }>();

function leerImagenPersistida(idBien: string, categoria: string): ImagenCommons | null {
  try {
    const guardada = window.localStorage.getItem(`imagen-bien:${idBien}`);
    if (!guardada) return null;
    const valor: unknown = JSON.parse(guardada);
    if (
      typeof valor === 'object' &&
      valor !== null &&
      'categoria' in valor &&
      'thumbUrl' in valor &&
      'sourceUrl' in valor &&
      valor.categoria === categoria &&
      typeof valor.thumbUrl === 'string' &&
      typeof valor.sourceUrl === 'string'
    ) {
      return { thumbUrl: valor.thumbUrl, sourceUrl: valor.sourceUrl };
    }
  } catch (error) {
    console.warn(`[CATALOGO] No se pudo recuperar la imagen guardada del bien ${idBien}.`, error);
  }
  return null;
}

function guardarImagenPersistida(idBien: string, categoria: string, imagen: ImagenCommons): void {
  try {
    window.localStorage.setItem(`imagen-bien:${idBien}`, JSON.stringify({
      categoria,
      thumbUrl: imagen.thumbUrl,
      sourceUrl: imagen.sourceUrl
    }));
  } catch (error) {
    console.warn(`[CATALOGO] No se pudo guardar la imagen seleccionada del bien ${idBien}.`, error);
  }
}

const categoriaParaBusqueda: Record<string, string> = {
  relojes: 'wristwatch',
  reloj: 'wristwatch',
  joyeria: 'jewelry',
  joyas: 'jewelry',
  arte: 'artwork',
  pintura: 'painting',
  pinturas: 'painting',
  escultura: 'sculpture',
  esculturas: 'sculpture',
  electronica: 'electronics',
  fotografia: 'camera',
  camara: 'camera',
  vehiculos: 'classic car',
  vehiculo: 'classic car',
  automoviles: 'classic car',
  autos: 'classic car',
  libros: 'book',
  libro: 'book',
  antiguedades: 'antique',
  antiguedad: 'antique',
  muebles: 'furniture',
  mueble: 'furniture',
  deportes: 'sports equipment',
  deporte: 'sports equipment',
  'instrumentos musicales': 'musical instrument',
  'instrumento musical': 'musical instrument',
  coleccionables: 'collectible',
  coleccionable: 'collectible',
  moda: 'fashion'
};

function normalizarCategoria(categoria: string): string {
  return categoria
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function buscarImagenesCommons(categoria: string): Promise<ImagenCommons[]> {
  const clave = normalizarCategoria(categoria);
  const existente = imagenesPorCategoria.get(clave);
  if (existente) return existente;

  const termino = categoriaParaBusqueda[clave] || clave;
  const parametros = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: termino,
    gsrnamespace: '6',
    gsrlimit: '20',
    prop: 'imageinfo',
    iiprop: 'url',
    iiurlwidth: '480',
    format: 'json',
    origin: '*'
  });
  const solicitud = fetch(`https://commons.wikimedia.org/w/api.php?${parametros.toString()}`)
    .then(async (respuesta) => {
      if (!respuesta.ok) throw new Error(`Wikimedia Commons respondió HTTP ${respuesta.status}.`);
      const resultado = await respuesta.json() as RespuestaBusquedaCommons;
      return Object.values(resultado.query?.pages || {}).flatMap((pagina) =>
        (pagina.imageinfo || []).flatMap((imagen) =>
          imagen.thumburl && imagen.descriptionurl
            ? [{ thumbUrl: imagen.thumburl, sourceUrl: imagen.descriptionurl }]
            : []
        )
      );
    });

  imagenesPorCategoria.set(clave, solicitud);
  return solicitud;
}

function ImagenCategoria({ categoria, idBien, titulo }: { categoria: string; idBien: string; titulo: string }) {
  const [imagen, establecerImagen] = useState<ImagenCommons | null>(null);
  const [estado, establecerEstado] = useState<'cargando' | 'lista' | 'sin-resultados' | 'error'>('cargando');
  const [detalleError, establecerDetalleError] = useState('');

  useEffect(() => {
    let activa = true;
    const categoriaNormalizada = normalizarCategoria(categoria);
    const imagenEnMemoria = imagenesPorBien.get(idBien);
    const imagenExistente = imagenEnMemoria?.categoria === categoriaNormalizada
      ? imagenEnMemoria.imagen
      : leerImagenPersistida(idBien, categoriaNormalizada);
    if (imagenExistente) {
      imagenesPorBien.set(idBien, { categoria: categoriaNormalizada, imagen: imagenExistente });
      establecerImagen(imagenExistente);
      establecerEstado('lista');
      return () => { activa = false; };
    }

    establecerEstado('cargando');
    establecerImagen(null);
    establecerDetalleError('');

    buscarImagenesCommons(categoria).then((imagenes) => {
      if (!activa) return;
      if (imagenes.length === 0) {
        establecerEstado('sin-resultados');
        return;
      }
      const indice = Math.floor(Math.random() * imagenes.length);
      const imagen = imagenes[indice];
      imagenesPorBien.set(idBien, { categoria: categoriaNormalizada, imagen });
      guardarImagenPersistida(idBien, categoriaNormalizada, imagen);
      establecerImagen(imagen);
      establecerEstado('lista');
    }).catch((error: unknown) => {
      if (!activa) return;
      establecerDetalleError(error instanceof Error ? error.message : 'Error desconocido al buscar imágenes.');
      establecerEstado('error');
    });

    return () => { activa = false; };
  }, [categoria, idBien]);

  return (
    <div className="item-art">
      {estado === 'lista' && imagen ? (
        <>
          <img
            src={imagen.thumbUrl}
            alt={`${titulo}, categoría ${categoria}`}
            loading="lazy"
            onError={() => {
              establecerDetalleError('No se pudo mostrar la imagen de Wikimedia Commons.');
              establecerEstado('error');
            }}
          />
          <a className="image-credit" href={imagen.sourceUrl} target="_blank" rel="noreferrer">
            Fuente
          </a>
        </>
      ) : (
        <span
          className="image-placeholder"
          role={estado === 'cargando' ? 'status' : 'img'}
          aria-label={estado === 'error' ? detalleError : `${titulo}, categoría ${categoria}`}
          title={estado === 'error' ? detalleError : undefined}
        >
          {estado === 'cargando' ? 'Cargando…' : estado === 'sin-resultados' ? 'Sin imagen' : 'Imagen no disponible'}
          {estado === 'error' && <span className="image-error-detail">{detalleError}</span>}
        </span>
      )}
    </div>
  );
}

export function VistaCatalogoIdentidad() {
  const [bienes, establecerBienes] = useState<BienResumen[]>([]);
  const [usuario, establecerUsuario] = useState<UsuarioSesion | null>(leerUsuarioSesion);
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
      notificarSesionActualizada();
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
    notificarSesionActualizada();
    establecerMensaje('Sesion cerrada.');
  }

  const bienesDisponibles = bienes.filter((bien) => bien.estado === 'DISPONIBLE').length;
  const tasacionTotal = bienes.reduce((total, bien) => total + bien.tasacionBase, 0);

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
              {bienes.map((bien) => (
                <article className="item-row" key={bien.id}>
                  <ImagenCategoria categoria={bien.categoria} idBien={bien.id} titulo={bien.titulo} />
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
                {puedeVender(usuario) ? (
                  <>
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
                  <p className="section-subtitle role-hint">Tu cuenta de comprador puede explorar bienes, pujar y configurar autopujas. Para publicar bienes necesitas un perfil vendedor.</p>
                )}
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
