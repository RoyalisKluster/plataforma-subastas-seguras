import { FormEvent, useEffect, useState } from 'react';
import { consultarApiGraphQL } from '../../compartido/clienteApi';
import { Icono } from '../../compartido/Icono';
import { SelectorBuscable, type OpcionSelector } from '../../compartido/SelectorBuscable';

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
  cadenaEslabones?: Array<{
    indice: number;
    tipoOperacion: string;
    postorId: string | null;
    monto: number;
    marcaTiempo: string;
    hashAnterior: string;
    hashActual: string;
  }>;
}

interface ResultadoCertificados {
  listarCertificadosNotariales: CertificadoNotarial[];
}

interface ResultadoVerificacion {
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

const CONSULTA_VERIFICAR = `
  query VerificarCadena($subastaId: String!) {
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

export function VistaNotaria() {
  const [certificados, establecerCertificados] = useState<CertificadoNotarial[]>([]);
  const [certificado, establecerCertificado] = useState<CertificadoNotarial | null>(null);
  const [subastaId, establecerSubastaId] = useState('');
  const [integridad, establecerIntegridad] = useState<boolean | null>(null);
  const [error, establecerError] = useState('');
  const [mensaje, establecerMensaje] = useState('');

  useEffect(() => {
    consultarApiGraphQL<ResultadoCertificados>(CONSULTA_CERTIFICADOS)
      .then((resultado) => establecerCertificados(resultado.listarCertificadosNotariales))
      .catch((e: Error) => establecerError(e.message));
  }, []);

  const opcionesCertificados: OpcionSelector[] = certificados.map((item) => ({
    valor: item.subastaId,
    titulo: item.subastaId,
    detalle: `${item.cerrada ? 'Cerrada' : 'En curso'} · ${item.totalEslabones} eslabones`
  }));

  async function verificar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    establecerError('');
    establecerMensaje('');
    const buscada = subastaId.trim();
    if (!buscada) return;

    try {
      const resultado = await consultarApiGraphQL<ResultadoVerificacion>(
        CONSULTA_VERIFICAR,
        { subastaId: buscada }
      );
      if (!resultado.consultarCertificadoSubasta) {
        establecerCertificado(null);
        establecerIntegridad(null);
        establecerError(`No se encontró certificado para la subasta ${buscada}.`);
        return;
      }
      establecerCertificado(resultado.consultarCertificadoSubasta);
      establecerIntegridad(resultado.verificarCadenaNotarial);
      establecerMensaje(resultado.verificarCadenaNotarial
        ? 'La cadena SHA-256 pasó la verificación.'
        : 'La cadena no pasó la verificación de integridad.');
    } catch (e) {
      establecerError((e as Error).message);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <div className="eyebrow">Registro criptográfico · MS-06</div>
          <h1 className="page-title">Notaría digital</h1>
          <p className="page-description">Consulta certificados y verifica la integridad SHA-256 de una subasta.</p>
        </div>
        <span className="badge dark"><Icono nombre="notaria" width={14} height={14} /> SHA-256</span>
      </div>

      {error && <p className="notice error" role="alert">{error}</p>}
      {mensaje && <p className={`notice ${integridad === false ? 'error' : ''}`} role="status">{mensaje}</p>}

      <div className="audit-layout">
        <section className="audit-stamp">
          <div className="audit-stamp-top">
            <div><div className="eyebrow audit-eyebrow">Certificado notarial</div><h2 className="audit-title">{certificado?.certificadoId ?? 'Selecciona una subasta'}</h2></div>
            <div className="audit-watermark"><Icono nombre="notaria" width={24} height={24} /></div>
          </div>
          <div className="audit-integrity">
            <span className={`integrity-icon ${integridad === true ? 'valid' : 'pending'}`}>{integridad === true ? '✓' : integridad === false ? '!' : '…'}</span>
            <div><strong>{integridad === true ? 'Integridad verificada' : integridad === false ? 'Integridad no válida' : 'Verificación pendiente'}</strong><span>Validación de la cadena SHA-256</span></div>
          </div>
          <p className="audit-hash">{certificado?.hashSelloFinal ?? 'El sello criptográfico aparecerá al verificar un certificado.'}</p>
        </section>

        <section className="panel audit-summary">
          <div className="panel-header"><div><h2 className="section-title">Verificar certificado</h2><p className="section-subtitle">Consulta pública vía GraphQL.</p></div><span className="badge">MS-06</span></div>
          <div className="panel-body">
            <form onSubmit={verificar}>
              <SelectorBuscable
                etiqueta="Certificado de subasta"
                nombre="subastaId"
                valor={subastaId}
                opciones={opcionesCertificados}
                onChange={establecerSubastaId}
                placeholder="Buscar certificado por ID..."
                mensajeVacio="No hay certificados para verificar."
              />
              <div className="form-actions"><button className="button" type="submit" disabled={!subastaId}>Verificar <Icono nombre="flecha" width={14} height={14} /></button></div>
            </form>
            {certificado && (
              <div className="certificate-details">
                <div className="audit-summary-line"><span>Bien</span><strong>{certificado.bienId}</strong></div>
                <div className="audit-summary-line"><span>Eslabones</span><strong>{certificado.totalEslabones}</strong></div>
                <div className="audit-summary-line"><span>Estado</span><strong>{certificado.cerrada ? 'Cerrada' : 'En curso'}</strong></div>
                {certificado.ganadorId && <div className="audit-summary-line"><span>Ganador</span><strong>{certificado.ganadorId}</strong></div>}
                <div className="audit-summary-line"><span>Monto final</span><strong>${certificado.montoFinal.toFixed(2)}</strong></div>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="panel alert-panel">
        <div className="panel-header"><div><h2 className="section-title">Expedientes notariales</h2><p className="section-subtitle">Certificados disponibles en el registro.</p></div><span className="badge">{certificados.length} certificados</span></div>
        {certificados.length === 0 ? (
          <div className="empty-state"><div><Icono nombre="notaria" width={25} height={25} /><strong>No hay certificados registrados</strong><p>Se mostrarán al cerrar o registrar operaciones de subasta.</p></div></div>
        ) : (
          <div className="alert-list">
            {certificados.map((item) => (
              <article className="alert-row" key={item.certificadoId}>
                <div className="risk-score"><Icono nombre="notaria" width={16} height={16} /></div>
                <div><h3 className="alert-title">{item.certificadoId}</h3><div className="item-meta">Subasta {item.subastaId} · {item.totalEslabones} eslabones · {item.cerrada ? 'Cerrada' : 'En curso'}</div></div>
                <button className="button secondary small" type="button" onClick={() => establecerSubastaId(item.subastaId)}>Seleccionar</button>
              </article>
            ))}
          </div>
        )}
      </section>

      {certificado?.cadenaEslabones && (
        <section className="panel chain-panel">
          <div className="panel-header"><div><h2 className="section-title">Cadena de eventos</h2><p className="section-subtitle">Hash previo y hash calculado por eslabón.</p></div><span className={`badge ${integridad ? '' : 'warning'}`}>{integridad ? 'VERIFICADA' : 'REVISAR'}</span></div>
          <div className="alert-list">
            {certificado.cadenaEslabones.map((eslabon) => (
              <article className="chain-row" key={eslabon.indice}>
                <div className="chain-index">{eslabon.indice.toString().padStart(2, '0')}</div>
                <div><strong>{eslabon.tipoOperacion}</strong><div className="item-meta">{eslabon.marcaTiempo} · {eslabon.postorId ?? 'Sistema'} · ${eslabon.monto.toFixed(2)}</div><code className="chain-hash">{eslabon.hashAnterior} → {eslabon.hashActual}</code></div>
              </article>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
