import { useState } from 'react';
import { VistaCatalogoIdentidad } from './modulos/catalogo-identidad/VistaCatalogoIdentidad';
import { VistaSalaSubastas } from './modulos/sala-subastas/VistaSalaSubastas';
import { VistaBilleteraGarantias } from './modulos/billetera-garantias/VistaBilleteraGarantias';
import { VistaSeguridadAuditoria } from './modulos/seguridad-auditoria/VistaSeguridadAuditoria';
import { Icono } from './compartido/Icono';

type PestanaActiva = 'catalogo' | 'subastas' | 'billetera' | 'auditoria';

export function Aplicacion() {
  const [pestana, establecerPestana] = useState<PestanaActiva>('catalogo');
  const pestanas: Array<{ id: PestanaActiva; numero: string; etiqueta: string; icono: 'catalogo' | 'subastas' | 'billetera' | 'auditoria' }> = [
    { id: 'catalogo', numero: '01', etiqueta: 'Catálogo e identidad', icono: 'catalogo' },
    { id: 'subastas', numero: '02', etiqueta: 'Sala de subastas', icono: 'subastas' },
    { id: 'billetera', numero: '03', etiqueta: 'Billetera y garantías', icono: 'billetera' },
    { id: 'auditoria', numero: '04', etiqueta: 'Seguridad y auditoría', icono: 'auditoria' }
  ];
  const etiquetaActiva = pestanas.find((item) => item.id === pestana)?.etiqueta ?? 'Catálogo e identidad';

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
              <span>{item.etiqueta}</span>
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
            <span className="environment-tag"><span className="sidebar-dot" /> Consola de mercado</span>
            <div className="avatar" aria-label="Cuenta de usuario">SS</div>
          </div>
        </header>
        <main className="page-content" key={pestana}>
        {pestana === 'catalogo' && <VistaCatalogoIdentidad />}
        {pestana === 'subastas' && <VistaSalaSubastas />}
        {pestana === 'billetera' && <VistaBilleteraGarantias />}
        {pestana === 'auditoria' && <VistaSeguridadAuditoria />}
        </main>
      </div>
    </div>
  );
}
