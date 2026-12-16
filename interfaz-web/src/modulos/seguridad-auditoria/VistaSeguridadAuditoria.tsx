import { useEffect, useState } from 'react';
import { consultarApiGraphQL } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';

interface RespuestaAuditoriaGQL {
  consultarCertificadoSubasta: {
    certificadoId: string;
    subastaId: string;
    totalEslabones: number;
    hashSelloFinal: string;
    integridadVerificada: boolean;
  } | null;
  listarAlertasFraude: Array<{
    alertaId: string;
    subastaId: string;
    postorSospechosoId: string;
    puntajeRiesgo: number;
    reglasActivadas: string[];
  }>;
}

const CONSULTA_AUDITORIA = `
  query {
    consultarCertificadoSubasta(subastaId: "sub-demo-01") {
      certificadoId
      subastaId
      totalEslabones
      hashSelloFinal
      integridadVerificada
    }
    listarAlertasFraude(puntajeMinimo: 50) {
      alertaId
      subastaId
      postorSospechosoId
      puntajeRiesgo
      reglasActivadas
    }
  }
`;

/**
 * MODULO DEL INTEGRANTE 2: Monitor Antifraude (Shill Bidding) y Notaria SHA-256 via GraphQL (MS-5).
 */
export function VistaSeguridadAuditoria() {
  const [datos, establecerDatos] = useState<RespuestaAuditoriaGQL | null>(null);
  const [error, establecerError] = useState<string>('');

  useEffect(() => {
    consultarApiGraphQL<RespuestaAuditoriaGQL>(CONSULTA_AUDITORIA)
      .then(establecerDatos)
      .catch((e: Error) => establecerError(e.message));
  }, []);

  const certificado = datos?.consultarCertificadoSubasta;
  const riesgoMaximo = datos?.listarAlertasFraude.reduce((maximo, alerta) => Math.max(maximo, alerta.puntajeRiesgo), 0) ?? 0;

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Verificación criptográfica · MS-05</div>
          <h1 className="page-title">Seguridad y auditoría</h1>
          <p className="page-description">Certificados SHA-256 y señales de riesgo registradas en la cadena de subasta.</p>
        </div>
        <span className="badge dark"><Icono nombre="auditoria" width={14} height={14} /> NOTARÍA DIGITAL</span>
      </div>

      {error && <p className="notice error" role="alert">No fue posible consultar GraphQL: {error}</p>}

      <div className="metrics-row">
        <div className="metric"><span className="metric-label">Certificado consultado</span><div className="metric-value metric-code">{certificado?.certificadoId ?? '—'}</div><span className="metric-note">Subasta sub-demo-01</span></div>
        <div className="metric"><span className="metric-label">Eslabones sellados</span><div className="metric-value">{certificado?.totalEslabones.toString().padStart(2, '0') ?? '—'}</div><span className="metric-note">Secuencia de operaciones</span></div>
        <div className="metric"><span className="metric-label">Alertas de riesgo</span><div className="metric-value">{datos?.listarAlertasFraude.length.toString().padStart(2, '0') ?? '—'}</div><span className="metric-note">Riesgo máximo {datos ? `${riesgoMaximo}/100` : 'pendiente'}</span></div>
      </div>

      <div className="audit-layout">
        <section className="audit-stamp">
          <div className="audit-stamp-top">
            <div><div className="eyebrow audit-eyebrow">Certificado notarial</div><h2 className="audit-title">{certificado?.certificadoId ?? 'Esperando certificado'}</h2></div>
            <div className="audit-watermark"><Icono nombre="auditoria" width={24} height={24} /></div>
          </div>
          <div className="audit-integrity"><span className={`integrity-icon ${certificado?.integridadVerificada ? 'valid' : 'pending'}`}>{certificado?.integridadVerificada ? '✓' : '…'}</span><div><strong>{certificado?.integridadVerificada ? 'Integridad verificada' : 'Verificación pendiente'}</strong><span>Validación de la cadena SHA-256</span></div></div>
          <p className="audit-hash">{certificado?.hashSelloFinal ?? 'El sello criptográfico aparecerá al recibir datos de auditoría.'}</p>
        </section>

        <section className="panel audit-summary">
          <div className="panel-header"><div><h2 className="section-title">Estado de la notaría</h2><p className="section-subtitle">Consulta del certificado vía GraphQL</p></div><span className={`badge ${certificado?.integridadVerificada ? '' : 'neutral'}`}>{certificado?.integridadVerificada ? 'VÁLIDO' : 'PENDIENTE'}</span></div>
          <div className="panel-body">
            <div className="audit-summary-line"><span>ID de subasta</span><code>sub-demo-01</code></div>
            <div className="audit-summary-line"><span>Total de eslabones</span><strong>{certificado?.totalEslabones ?? '—'}</strong></div>
            <div className="audit-summary-line"><span>Algoritmo de sello</span><strong>SHA-256</strong></div>
            <div className="audit-summary-line"><span>Integridad</span><strong className={certificado?.integridadVerificada ? 'text-valid' : ''}>{certificado?.integridadVerificada ? 'Verificada' : 'Sin verificar'}</strong></div>
          </div>
        </section>
      </div>

      <section className="panel alert-panel">
        <div className="panel-header"><div><h2 className="section-title">Señales antifraude</h2><p className="section-subtitle">Alertas con puntaje de riesgo igual o mayor a 50.</p></div><span className="badge warning">UMBRAL 50+</span></div>
        {!datos || datos.listarAlertasFraude.length === 0 ? (
          <div className="empty-state"><div><Icono nombre="auditoria" width={25} height={25} /><strong>Sin alertas para mostrar</strong><p>Los registros relevantes aparecerán en esta lista.</p></div></div>
        ) : (
          <div className="alert-list">
            {datos.listarAlertasFraude.map((alerta) => (
              <article className="alert-row" key={alerta.alertaId}>
                <div className="risk-score">{alerta.puntajeRiesgo}</div>
                <div><h3 className="alert-title">Señal de actividad sospechosa</h3><div className="item-meta">Subasta {alerta.subastaId} · Postor {alerta.postorSospechosoId}</div><div className="alert-rules">{alerta.reglasActivadas.map((regla) => <span className="badge neutral" key={regla}>{regla.replace(/_/g, ' ')}</span>)}</div></div>
                <span className={`badge ${alerta.puntajeRiesgo >= 70 ? 'warning' : 'neutral'}`}>{alerta.puntajeRiesgo >= 70 ? 'ALTO' : 'REVISAR'}</span>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
