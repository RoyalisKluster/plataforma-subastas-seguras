import { useEffect, useState } from 'react';
import { consultarApiGraphQL } from '../../compartido/clienteApi';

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

  return (
    <section>
      <h2>Monitor Antifraude y Notaría Criptográfica SHA-256 (MS-5: FastAPI + GraphQL)</h2>
      <p>Responsable de rama: <strong>Integrante 2</strong>. Consume <code>POST /graphql</code> vía Puerta de Enlace.</p>
      {error && <p style={{ color: '#b91c1c' }}>Aviso de conexión base: {error}</p>}
      {datos?.consultarCertificadoSubasta && (
        <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px', marginBottom: '1rem' }}>
          <h3>Certificado Notarial: {datos.consultarCertificadoSubasta.certificadoId}</h3>
          <p>Eslabones encadenados: {datos.consultarCertificadoSubasta.totalEslabones}</p>
          <p>Integridad SHA-256: {datos.consultarCertificadoSubasta.integridadVerificada ? 'VERIFICADA' : 'ALTERADA'}</p>
          <p style={{ wordBreak: 'break-all' }}>
            <small>Sello actual: {datos.consultarCertificadoSubasta.hashSelloFinal}</small>
          </p>
        </div>
      )}
      {datos && datos.listarAlertasFraude.length > 0 && (
        <div>
          <h3>Alertas de Colusión / Shill Bidding</h3>
          <ul>
            {datos.listarAlertasFraude.map((a) => (
              <li key={a.alertaId}>
                Subasta <code>{a.subastaId}</code> — Postor <code>{a.postorSospechosoId}</code> — Riesgo:{' '}
                <strong>{a.puntajeRiesgo}/100</strong> ({a.reglasActivadas.join(', ')})
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* TODO [Integrante 2]: Implementar buscador verificador de certificados por ID de subasta y visor de cadena de hashes. */}
    </section>
  );
}
