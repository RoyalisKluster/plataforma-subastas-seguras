const assert = require('node:assert/strict');
const { test } = require('node:test');
const { ServicioAplicacionSubastas } = require('../dist/aplicacion/casos-uso/servicio-aplicacion-subastas');
const { Dinero, Puja, Subasta } = require('../dist/dominio/agregados/subasta');

function crearSubasta(fechaCierre = new Date('2099-01-01T00:00:00.000Z')) {
  return new Subasta(
    'sub-1',
    'bien-1',
    'Bien de prueba',
    'usr-vendedor',
    new Dinero(100),
    new Dinero(120),
    new Dinero(10),
    fechaCierre
  );
}

test('compensa la garantia cuando el agregado rechaza la puja', async () => {
  const subasta = crearSubasta();
  const compensaciones = [];
  const repositorio = {
    guardar: async () => assert.fail('No debe guardar una puja rechazada'),
    obtenerPorId: async () => subasta,
    listarTodas: async () => [subasta]
  };
  const custodia = {
    solicitarRetencionGarantia: async () => ({ retencionId: 'ret-1', montoRetenido: 10 }),
    compensarRetencionGarantia: async (...argumentos) => compensaciones.push(argumentos)
  };
  const eventos = { publicarEvento: async () => assert.fail('No debe emitir eventos') };
  const bloqueo = { ejecutarConBloqueo: async (_id, accion) => accion() };
  const catalogo = { reservarBien: async () => {}, liberarBien: async () => {} };
  const servicio = new ServicioAplicacionSubastas(repositorio, custodia, eventos, bloqueo, catalogo);

  await assert.rejects(() => servicio.realizarPuja({
    subastaId: 'sub-1',
    postorId: 'usr-comprador',
    monto: 50,
    origen: 'MANUAL'
  }));
  assert.equal(compensaciones.length, 1);
  assert.equal(compensaciones[0][0], 'ret-1');
});

test('emite eventos y extiende el cierre al registrar una puja valida', async () => {
  const cierre = new Date(Date.now() + 20000);
  const subasta = crearSubasta(cierre);
  const emitidos = [];
  let guardados = 0;
  const repositorio = {
    guardar: async () => { guardados += 1; },
    obtenerPorId: async () => subasta,
    listarTodas: async () => [subasta]
  };
  const custodia = {
    solicitarRetencionGarantia: async () => ({ retencionId: 'ret-1', montoRetenido: 10 }),
    compensarRetencionGarantia: async () => {}
  };
  const eventos = { publicarEvento: async (tipo, datos) => emitidos.push({ tipo, datos }) };
  const bloqueo = { ejecutarConBloqueo: async (_id, accion) => accion() };
  const catalogo = { reservarBien: async () => {}, liberarBien: async () => {} };
  const servicio = new ServicioAplicacionSubastas(repositorio, custodia, eventos, bloqueo, catalogo);

  await servicio.realizarPuja({
    subastaId: 'sub-1',
    postorId: 'usr-comprador',
    monto: 100,
    origen: 'MANUAL'
  });
  assert.equal(guardados, 1);
  assert.equal(emitidos[0].tipo, 'subasta.puja.registrada');
  assert.ok(subasta.obtenerFechaCierre() > cierre);
});

test('cierra y emite el evento de adjudicacion solo si se alcanza la reserva', () => {
  const subasta = crearSubasta(new Date('2025-01-01T00:00:00.000Z'));
  subasta.registrarPuja(new Puja(
    'puja-1',
    'usr-comprador',
    new Dinero(120),
    'ret-1',
    'MANUAL',
    new Date('2024-12-31T23:59:00.000Z')
  ));

  const resultado = subasta.cerrarYAdjudicar(new Date('2025-01-01T00:00:00.000Z'));
  assert.equal(resultado.adjudicada, true);
  assert.equal(resultado.eventoDominio.tipoEvento, 'subasta.cerrada.adjudicada');
  assert.equal(resultado.eventoDominio.postorId, 'usr-comprador');

  const reservaNoAlcanzada = crearSubasta(new Date('2025-01-01T00:00:00.000Z'));
  reservaNoAlcanzada.registrarPuja(new Puja(
    'puja-2',
    'usr-comprador',
    new Dinero(100),
    'ret-2',
    'MANUAL',
    new Date('2024-12-31T23:59:00.000Z')
  ));
  const cierreDesierto = reservaNoAlcanzada.cerrarYAdjudicar(new Date('2025-01-01T00:00:00.000Z'));
  assert.equal(cierreDesierto.adjudicada, false);
  assert.equal(cierreDesierto.eventoDominio, null);
});
