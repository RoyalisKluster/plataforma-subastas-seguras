import { FormEvent, useEffect, useState } from 'react';
import { consultarApiGraphQL, consultarApiRest } from '../../compartido/clienteApi';

interface EslabonNotarial {
  indice: number;
  tipoOperacion: string;
  postorId: string | null;
  monto: number;
  marcaTiempo: string;
  hashAnterior: string;
  hashActual: string;
}

interface CertificadoNotarial {
  certificadoId: string;
  subastaId: string;
  bienId: string;
  cerrada: boolean;
  ganadorId: string | null;
  montoFinal: number;
  fechaEmision: string | null;
  totalEslabones: number;
  hashRaiz: string;
  hashSelloFinal: string;
  integridadVerificada: boolean;
  cadenaEslabones?: EslabonNotarial[];
}

interface AlertaFraude {
  alertaId: string;
  subastaId: string;
  postorSospechosoId: string;
  vendedorId: string;
  puntajeRiesgo: number;
  reglasActivadas: string[];
  subastaCongelada: boolean;
  fechaDeteccion: string;
}

interface RespuestaListaCertificadosGQL {
  listarCertificadosNotariales: CertificadoNotarial[];
}

interface RespuestaDetalleCertificadoGQL {
  consultarCertificadoSubasta: CertificadoNotarial | null;
  verificarCadenaNotarial: boolean;
}

const CONSULTA_CERTIFICADOS = `
  query ListarCertificados {
    listarCertificadosNotariales {
      certificadoId
      subastaId
      bienId
      cerrada
      ganadorId
      montoFinal
      fechaEmision
      totalEslabones
      hashRaiz
      hashSelloFinal
      integridadVerificada
    }
  }
`;

const CONSULTA_VERIFICAR_SUBASTA = `
  query VerificarSubasta($subastaId: String!) {
    verificarCadenaNotarial(subastaId: $subastaId)
    consultarCertificadoSubasta(subastaId: $subastaId) {
      certificadoId
      subastaId
      bienId
      cerrada
      ganadorId
      montoFinal
      fechaEmision
      totalEslabones
      hashRaiz
      hashSelloFinal
      integridadVerificada
      cadenaEslabones {
        indice
        tipoOperacion
        postorId
        monto
        marcaTiempo
        hashAnterior
        hashActual
      }
    }
  }
`;

/**
 * Monitor separado en los dos microservicios especializados:
 * - MS-5 `servicio-antifraude`: alertas REST (`/api/v1/antifraude/alertas`)
 * - MS-6 `servicio-notaria`: certificados SHA-256 GraphQL (`/graphql`)
 */
export function VistaSeguridadAuditoria() {
  const [certificados, establecerCertificados] = useState<CertificadoNotarial[]>([]);
  const [alertas, establecerAlertas] = useState<AlertaFraude[]>([]);
  const [puntajeMinimo, establecerPuntajeMinimo] = useState<number>(30);
  const [subastaBuscada, establecerSubastaBuscada] = useState<string>('sub-demo-01');
  const [certificadoDetalle, establecerCertificadoDetalle] = useState<CertificadoNotarial | null>(null);
  const [mensaje, establecerMensaje] = useState<string>('');
  const [error, establecerError] = useState<string>('');
  const sesionActiva = Boolean(sessionStorage.getItem('usuario'));

  async function cargarTablero(minimo = puntajeMinimo) {
    const [datosCertificados, listaAlertas] = await Promise.all([
      consultarApiGraphQL<RespuestaListaCertificadosGQL>(CONSULTA_CERTIFICADOS),
      consultarApiRest<AlertaFraude[]>(`/api/v1/antifraude/alertas?puntajeMinimo=${minimo}`)
    ]);
    establecerCertificados(datosCertificados.listarCertificadosNotariales);
    establecerAlertas(listaAlertas);
  }

  useEffect(() => {
    cargarTablero(puntajeMinimo).catch((e: Error) => establecerError(e.message));
  }, [puntajeMinimo]);

  async function verificarCertificadoPorId(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    establecerError('');
    establecerMensaje('');
    const idLimpio = subastaBuscada.trim();
    if (!idLimpio) return;

    try {
      const resultado = await consultarApiGraphQL<RespuestaDetalleCertificadoGQL>(
        CONSULTA_VERIFICAR_SUBASTA,
        { subastaId: idLimpio }
      );
      if (!resultado.consultarCertificadoSubasta) {
        establecerCertificadoDetalle(null);
        establecerError(`No se encontró cadena notarial registrada para la subasta '${idLimpio}'.`);
        return;
      }
      establecerCertificadoDetalle(resultado.consultarCertificadoSubasta);
      establecerMensaje(
        resultado.verificarCadenaNotarial
          ? `Cadena SHA-256 verificada íntegramente (${resultado.consultarCertificadoSubasta.totalEslabones} eslabones).`
          : 'ADVERTENCIA: Se detectó inconsistencia criptográfica en la cadena.'
      );
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  async function emitirCongelamientoManual(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    establecerError('');
    establecerMensaje('');

    try {
      const alerta = await consultarApiRest<AlertaFraude>('/api/v1/antifraude/alertas', {
        method: 'POST',
        body: JSON.stringify({
          subastaId: String(datos.get('subastaId')).trim(),
          postorSospechosoId: String(datos.get('postorId')).trim(),
          motivo: String(datos.get('motivo')).trim()
        })
      });
      formulario.reset();
      establecerMensaje(
        `Alerta ${alerta.alertaId} emitida por servicio-antifraude. Evento de congelamiento enviado.`
      );
      await cargarTablero();
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  return (
    <section>
      <h2>Antifraude (MS-5) y Notaría Criptográfica SHA-256 (MS-6: GraphQL)</h2>
      <p>
        Alertas de colusión vía <code>/api/v1/antifraude/alertas</code> (<code>servicio-antifraude</code>) y
        certificados SHA-256 vía <code>POST /graphql</code> (<code>servicio-notaria</code>).
      </p>
      {error && (
        <p role="alert" style={{ color: '#b91c1c' }}>
          {error}
        </p>
      )}
      {mensaje && <p role="status">{mensaje}</p>}

      <div style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px', marginBottom: '1.5rem' }}>
        <h3>Verificador Público de Certificado e Integridad SHA-256</h3>
        <form onSubmit={verificarCertificadoPorId} style={{ marginBottom: '1rem' }}>
          <label>
            ID de Subasta{' '}
            <input
              value={subastaBuscada}
              onChange={(e) => establecerSubastaBuscada(e.target.value)}
              required
              placeholder="sub-demo-01"
            />
          </label>{' '}
          <button type="submit">Verificar cadena SHA-256</button>
        </form>

        {certificadoDetalle && (
          <div style={{ background: '#f8fafc', padding: '0.9rem', borderRadius: '6px' }}>
            <p>
              <strong>Certificado:</strong> <code>{certificadoDetalle.certificadoId}</code> |{' '}
              <strong>Estado acta:</strong>{' '}
              <code>{certificadoDetalle.cerrada ? 'SELLADA / ADJUDICADA' : 'EN CURSO'}</code> |{' '}
              <strong>Integridad SHA-256:</strong>{' '}
              <strong style={{ color: certificadoDetalle.integridadVerificada ? '#15803d' : '#b91c1c' }}>
                {certificadoDetalle.integridadVerificada ? 'VERIFICADA' : 'ALTERADA'}
              </strong>
            </p>
            {certificadoDetalle.ganadorId && (
              <p>
                <strong>Ganador adjudicado:</strong> <code>{certificadoDetalle.ganadorId}</code> — Monto final: $
                {certificadoDetalle.montoFinal.toFixed(2)}
              </p>
            )}
            <p style={{ wordBreak: 'break-all', margin: '0.3rem 0' }}>
              <small>
                <strong>Hash Raíz:</strong> {certificadoDetalle.hashRaiz}
              </small>
            </p>
            <p style={{ wordBreak: 'break-all', margin: '0.3rem 0' }}>
              <small>
                <strong>Hash Sello Final:</strong> {certificadoDetalle.hashSelloFinal}
              </small>
            </p>
            {certificadoDetalle.cadenaEslabones && (
              <details style={{ marginTop: '0.75rem' }}>
                <summary>
                  Inspeccionar los {certificadoDetalle.cadenaEslabones.length} eslabones criptográficos
                </summary>
                <ol>
                  {certificadoDetalle.cadenaEslabones.map((eslabon) => (
                    <li key={eslabon.indice} style={{ marginBottom: '0.5rem', wordBreak: 'break-all' }}>
                      <strong>{eslabon.tipoOperacion}</strong> — Monto: ${eslabon.monto.toFixed(2)}{' '}
                      {eslabon.postorId ? `| Postor: ${eslabon.postorId}` : ''} ({eslabon.marcaTiempo})
                      <br />
                      <small>Previo: {eslabon.hashAnterior}</small>
                      <br />
                      <small>Actual: {eslabon.hashActual}</small>
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </div>
        )}
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <h3>Expedientes Notariales Registrados ({certificados.length})</h3>
        {certificados.length === 0 ? (
          <p>No hay cadenas notariales registradas todavía.</p>
        ) : (
          <ul>
            {certificados.map((c) => (
              <li key={c.certificadoId} style={{ marginBottom: '0.5rem' }}>
                Subasta <code>{c.subastaId}</code> ({c.totalEslabones} eslabones) —{' '}
                <code>{c.cerrada ? `ADJUDICADA ($${c.montoFinal.toFixed(2)})` : 'ACTIVA'}</code> — Integridad:{' '}
                <strong>{c.integridadVerificada ? 'OK' : 'FALLO'}</strong>{' '}
                <button
                  type="button"
                  onClick={() => {
                    establecerSubastaBuscada(c.subastaId);
                  }}
                >
                  Seleccionar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={{ marginBottom: '1.5rem' }}>
        <h3>Alertas de Colusión / Shill Bidding</h3>
        <label>
          Filtrar por riesgo mínimo:{' '}
          <select
            value={puntajeMinimo}
            onChange={(e) => establecerPuntajeMinimo(Number(e.target.value))}
          >
            <option value={0}>Todas (0+)</option>
            <option value={30}>Sospecha moderada (30+)</option>
            <option value={70}>Críticas con congelamiento (70+)</option>
          </select>
        </label>
        {alertas.length === 0 ? (
          <p>No existen alertas que superen el umbral seleccionado.</p>
        ) : (
          <ul>
            {alertas.map((a) => (
              <li key={a.alertaId} style={{ marginBottom: '0.6rem' }}>
                <strong>Riesgo {a.puntajeRiesgo}/100</strong> — Subasta <code>{a.subastaId}</code> — Postor{' '}
                <code>{a.postorSospechosoId}</code> — Reglas: <code>{a.reglasActivadas.join(', ')}</code>{' '}
                {a.subastaCongelada && <strong style={{ color: '#b91c1c' }}>[SUBASTA CONGELADA]</strong>}
              </li>
            ))}
          </ul>
        )}
      </div>

      {sesionActiva && (
        <form
          onSubmit={emitirCongelamientoManual}
          style={{ padding: '1rem', border: '1px solid #cbd5e1', borderRadius: '8px' }}
        >
          <h3>Reportar colusión manual y congelar subasta (POST /api/v1/antifraude/alertas)</h3>
          <label>
            ID Subasta <input name="subastaId" required placeholder="sub-..." />
          </label>{' '}
          <label>
            ID Postor sospechoso <input name="postorId" required placeholder="usr-..." />
          </label>{' '}
          <label>
            Motivo <input name="motivo" required maxLength={120} placeholder="OPERACION_COLUDIDA_VERIFICADA" />
          </label>{' '}
          <button type="submit">Emitir alerta de congelamiento</button>
        </form>
      )}
    </section>
  );
}
