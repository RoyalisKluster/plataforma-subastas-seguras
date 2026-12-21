import { useEffect, useState } from 'react';
import { VistaCatalogoIdentidad } from './modulos/catalogo-identidad/VistaCatalogoIdentidad';
import { VistaSalaSubastas } from './modulos/sala-subastas/VistaSalaSubastas';
import { VistaBilleteraGarantias } from './modulos/billetera-garantias/VistaBilleteraGarantias';
import { VistaAutopuja } from './modulos/autopuja/VistaAutopuja';
import { VistaAntifraude } from './modulos/seguridad-auditoria/VistaAntifraude';
import { VistaNotaria } from './modulos/seguridad-auditoria/VistaNotaria';
import { Icono } from './compartido/Icono';
import { EVENTO_SESION_ACTUALIZADA, leerUsuarioSesion, type UsuarioSesion } from './compartido/sesion';

type PestanaActiva = 'catalogo' | 'subastas' | 'billetera' | 'autopuja' | 'antifraude' | 'notaria';

export function Aplicacion() {
  const [pestana, establecerPestana] = useState<PestanaActiva>('catalogo');
  const [usuario, establecerUsuario] = useState<UsuarioSesion | null>(leerUsuarioSesion);
  const pestanas: Array<{ id: PestanaActiva; numero: string; etiqueta: string; servicio: string; icono: 'catalogo' | 'subastas' | 'billetera' | 'autopuja' | 'antifraude' | 'notaria' }> = [
    { id: 'catalogo', numero: '01', etiqueta: 'Catálogo', servicio: 'Servicio de catálogo', icono: 'catalogo' },
    { id: 'subastas', numero: '02', etiqueta: 'Subastas', servicio: 'Servicio de subastas', icono: 'subastas' },
    { id: 'billetera', numero: '03', etiqueta: 'Billetera', servicio: 'Servicio de billetera', icono: 'billetera' },
    { id: 'autopuja', numero: '04', etiqueta: 'Autopuja', servicio: 'Servicio de autopuja', icono: 'autopuja' },
    { id: 'antifraude', numero: '05', etiqueta: 'Antifraude', servicio: 'Servicio antifraude', icono: 'antifraude' },
    { id: 'notaria', numero: '06', etiqueta: 'Notaría', servicio: 'Servicio de notaría', icono: 'notaria' }
  ];
  const etiquetaActiva = pestanas.find((item) => item.id === pestana)?.servicio ?? 'Servicio de catálogo';

  useEffect(() => {
    const sincronizarSesion = () => establecerUsuario(leerUsuarioSesion());
    window.addEventListener(EVENTO_SESION_ACTUALIZADA, sincronizarSesion);
    window.addEventListener('storage', sincronizarSesion);
    return () => {
      window.removeEventListener(EVENTO_SESION_ACTUALIZADA, sincronizarSesion);
      window.removeEventListener('storage', sincronizarSesion);
    };
  }, []);

  const iniciales = usuario?.nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((parte) => parte.charAt(0).toUpperCase())
    .join('') || 'SS';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S.</div>
          <div>
            <div className="brand-name">Subasta Segura</div>
            <div className="brand-caption">mercado verificado</div>
          </div>
        </div>
        <div className="nav-label">Espacio de trabajo</div>
        <nav className="nav-list" aria-label="Secciones principales">
          {pestanas.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item${pestana === item.id ? ' active' : ''}`}
              aria-current={pestana === item.id ? 'page' : undefined}
              onClick={() => establecerPestana(item.id)}
            >
              <span className="nav-index">{item.numero}</span>
              <Icono nombre={item.icono} />
              <span><strong>{item.etiqueta}</strong><small>{item.servicio}</small></span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><span className="sidebar-dot" /> Operaciones de subasta<br />y custodia digital</div>
          <div className="sidebar-foot">PLATAFORMA · U2</div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Operaciones</span><span>/</span><strong>{etiquetaActiva}</strong></div>
          <div className="topbar-right">
            <span className="environment-tag"><span className="sidebar-dot" /> {usuario ? usuario.rol : 'Sesión no iniciada'}</span>
            <div className="account-summary">
              <div className="account-copy">
                <strong>{usuario?.nombre ?? 'Invitado'}</strong>
                <small>{usuario?.correo ?? 'Inicia sesión en Catálogo'}</small>
              </div>
              <div className="avatar" aria-label={usuario ? `Cuenta de ${usuario.nombre}` : 'Cuenta de invitado'}>{iniciales}</div>
            </div>
          </div>
        </header>
        <main className="page-content" key={pestana}>
        {pestana === 'catalogo' && <VistaCatalogoIdentidad />}
        {pestana === 'subastas' && <VistaSalaSubastas />}
        {pestana === 'billetera' && <VistaBilleteraGarantias />}
        {pestana === 'autopuja' && <VistaAutopuja />}
        {pestana === 'antifraude' && <VistaAntifraude />}
        {pestana === 'notaria' && <VistaNotaria />}
        </main>
      </div>
    </div>
  );
}
