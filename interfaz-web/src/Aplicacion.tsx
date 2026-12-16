import { useState } from 'react';
import { VistaCatalogoIdentidad } from './modulos/catalogo-identidad/VistaCatalogoIdentidad';
import { VistaSalaSubastas } from './modulos/sala-subastas/VistaSalaSubastas';
import { VistaBilleteraGarantias } from './modulos/billetera-garantias/VistaBilleteraGarantias';
import { VistaSeguridadAuditoria } from './modulos/seguridad-auditoria/VistaSeguridadAuditoria';

type PestanaActiva = 'catalogo' | 'subastas' | 'billetera' | 'auditoria';

export function Aplicacion() {
  const [pestana, establecerPestana] = useState<PestanaActiva>('catalogo');

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', maxWidth: '1040px', margin: '0 auto', padding: '1.5rem' }}>
      <header style={{ borderBottom: '2px solid #e2e8f0', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0 }}>Plataforma de Subastas Seguras de Bienes</h1>
        <p style={{ margin: '0.4rem 0 1rem', color: '#475569' }}>
          DDD + Arquitectura Hexagonal + Microservicios Políglotas (API Gateway, Escrow Saga, Proxy Auto-Bidding y Notaría SHA-256)
        </p>
        <nav style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button onClick={() => establecerPestana('catalogo')}>1. Catálogo e Identidad</button>
          <button onClick={() => establecerPestana('subastas')}>2. Subastas y Autopujas</button>
          <button onClick={() => establecerPestana('billetera')}>3. Billetera y Garantía Escrow</button>
          <button onClick={() => establecerPestana('auditoria')}>4. Antifraude y Notaría GraphQL</button>
        </nav>
      </header>

      <main>
        {pestana === 'catalogo' && <VistaCatalogoIdentidad />}
        {pestana === 'subastas' && <VistaSalaSubastas />}
        {pestana === 'billetera' && <VistaBilleteraGarantias />}
        {pestana === 'auditoria' && <VistaSeguridadAuditoria />}
      </main>
    </div>
  );
}
