const assert = require('node:assert/strict');
const { test } = require('node:test');
const jwt = require('jsonwebtoken');
const { DisyuntorServicio } = require('../dist/resiliencia-disyuntor');
const {
  crearMiddlewareAutenticacionJwt,
  motivoDenegacionPorRol,
  esRutaPublica,
  extraerYValidarTokenJwt
} = require('../dist/seguridad-jwt');

const {
  ConflictoAutenticacionError,
  CredencialesInvalidasError,
  RepositorioUsuariosMemoriaGateway,
  ServicioAutenticacionGateway
} = require('../dist/servicio-autenticacion');

const SECRETO_PRUEBA = 'secreto_de_pruebas_unitario_con_mas_de_32_caracteres_seguros';

test('registra usuarios, emite JWT y rechaza duplicados o claves incorrectas en la pasarela', async () => {
  const repo = new RepositorioUsuariosMemoriaGateway();
  const servicio = new ServicioAutenticacionGateway(repo, () => SECRETO_PRUEBA, '1h');

  const registro = await servicio.registrarUsuario({
    nombre: 'Carlos Perez',
    correo: 'CARLOS@correo.com',
    contrasena: 'claveSegura123',
    rol: 'COMPRADOR'
  });
  assert.ok(registro.token);
  assert.equal(registro.usuario.correo, 'carlos@correo.com');

  const credenciales = extraerYValidarTokenJwt(`Bearer ${registro.token}`, SECRETO_PRUEBA);
  assert.equal(credenciales.usuarioId, registro.usuario.id);
  assert.equal(credenciales.rol, 'COMPRADOR');

  await assert.rejects(
    () =>
      servicio.registrarUsuario({
        nombre: 'Duplicado',
        correo: 'carlos@correo.com',
        contrasena: 'claveSegura123',
        rol: 'COMPRADOR'
      }),
    ConflictoAutenticacionError
  );

  await assert.rejects(
    () => servicio.iniciarSesion({ correo: 'carlos@correo.com', contrasena: 'incorrecta' }),
    CredencialesInvalidasError
  );

  const ingreso = await servicio.iniciarSesion({
    correo: 'carlos@correo.com',
    contrasena: 'claveSegura123'
  });
  assert.ok(ingreso.token);
});

test('clasifica correctamente rutas publicas y rutas protegidas en la pasarela', () => {
  assert.equal(esRutaPublica('GET', '/salud'), true);
  assert.equal(esRutaPublica('POST', '/api/v1/autenticacion/ingreso'), true);
  assert.equal(esRutaPublica('GET', '/api/v1/bienes'), true);
  assert.equal(esRutaPublica('GET', '/api/v1/subastas/sub-1'), true);
  assert.equal(esRutaPublica('GET', '/api/v1/subastas/sub-1/postores'), false);
  assert.equal(esRutaPublica('POST', '/graphql'), true);

  assert.equal(esRutaPublica('POST', '/api/v1/bienes'), false);
  assert.equal(esRutaPublica('POST', '/api/v1/subastas/sub-1/pujas'), false);
  assert.equal(esRutaPublica('GET', '/api/v1/billeteras/usr-1'), false);
  assert.equal(esRutaPublica('POST', '/api/v1/billeteras/usr-1/depositos'), false);
  assert.equal(esRutaPublica('POST', '/api/v1/autopujas'), false);
});

test('valida JWT valido, limpia encabezados suplantados y rechaza solicitudes sin token en rutas privadas', () => {
  const token = jwt.sign(
    { correo: 'ana@correo.com', rol: 'COMPRADOR' },
    SECRETO_PRUEBA,
    { subject: 'usr-ana-1', expiresIn: '1h' }
  );

  const credenciales = extraerYValidarTokenJwt(`Bearer ${token}`, SECRETO_PRUEBA);
  assert.equal(credenciales.usuarioId, 'usr-ana-1');
  assert.equal(credenciales.rol, 'COMPRADOR');

  const middleware = crearMiddlewareAutenticacionJwt(() => SECRETO_PRUEBA);

  // 1) Intento sin token a ruta protegida intentando falsificar x-usuario-id -> 401
  let codigoRespuesta = 200;
  const reqSinToken = {
    method: 'POST',
    originalUrl: '/api/v1/billeteras/usr-ana-1/depositos',
    headers: { 'x-usuario-id': 'admin-suplantado' }
  };
  const resSimulada = {
    status(c) {
      codigoRespuesta = c;
      return this;
    },
    json() {
      return this;
    }
  };
  let pasoSiguiente = false;
  middleware(reqSinToken, resSimulada, () => {
    pasoSiguiente = true;
  });
  assert.equal(pasoSiguiente, false);
  assert.equal(codigoRespuesta, 401);
  assert.equal(reqSinToken.headers['x-usuario-id'], undefined);

  // 2) Solicitud autenticada sobrescribe encabezados con identidad real del JWT
  const reqConToken = {
    method: 'POST',
    originalUrl: '/api/v1/billeteras/usr-ana-1/depositos',
    headers: {
      authorization: `Bearer ${token}`,
      'x-usuario-id': 'admin-suplantado'
    }
  };
  let autenticado = false;
  middleware(reqConToken, resSimulada, () => {
    autenticado = true;
  });
  assert.equal(autenticado, true);
  assert.equal(reqConToken.headers['x-usuario-id'], 'usr-ana-1');
  assert.equal(reqConToken.headers['x-usuario-correo'], 'ana@correo.com');
  assert.equal(reqConToken.headers['x-usuario-rol'], 'COMPRADOR');
});

test('autoriza operaciones por rol y limita las consultas a la billetera y agentes propios', () => {
  assert.equal(motivoDenegacionPorRol('POST', '/api/v1/bienes', 'usr-vendedor', 'VENDEDOR'), null);
  assert.equal(motivoDenegacionPorRol('POST', '/api/v1/subastas', 'usr-ambos', 'AMBOS'), null);
  assert.match(
    motivoDenegacionPorRol('POST', '/api/v1/bienes', 'usr-comprador', 'COMPRADOR'),
    /VENDEDOR/
  );
  assert.equal(
    motivoDenegacionPorRol('POST', '/api/v1/subastas/sub-1/pujas', 'usr-comprador', 'COMPRADOR'),
    null
  );
  assert.match(
    motivoDenegacionPorRol('POST', '/api/v1/autopujas', 'usr-vendedor', 'VENDEDOR'),
    /COMPRADOR/
  );
  assert.equal(
    motivoDenegacionPorRol('GET', '/api/v1/billeteras/usr-ana', 'usr-ana', 'COMPRADOR'),
    null
  );
  assert.match(
    motivoDenegacionPorRol('GET', '/api/v1/billeteras/usr-ana', 'usr-otra', 'COMPRADOR'),
    /propia cuenta/
  );
  assert.equal(
    motivoDenegacionPorRol('GET', '/api/v1/autopujas?usuarioId=usr-ana', 'usr-ana', 'COMPRADOR'),
    null
  );
  assert.match(
    motivoDenegacionPorRol('GET', '/api/v1/autopujas', 'usr-ana', 'COMPRADOR'),
    /propios agentes/
  );
  assert.match(
    motivoDenegacionPorRol('PATCH', '/api/v1/bienes/bien-1/estado', 'usr-vendedor', 'VENDEDOR'),
    /interna/
  );
  assert.match(
    motivoDenegacionPorRol('POST', '/api/v1/garantias/retenciones', 'usr-comprador', 'COMPRADOR'),
    /interna/
  );
});

test('disyuntor (Circuit Breaker) abre tras fallos consecutivos y se recupera tras enfriamiento', () => {
  let relojActual = 1000;
  const disyuntor = new DisyuntorServicio('servicio-billetera-garantia', 2, 5000, () => relojActual);

  assert.equal(disyuntor.obtenerEstado(), 'CERRADO');
  assert.equal(disyuntor.puedeEjecutar(), true);
  disyuntor.registrarFallo();
  assert.equal(disyuntor.obtenerEstado(), 'CERRADO');

  disyuntor.registrarFallo();
  assert.equal(disyuntor.obtenerEstado(), 'ABIERTO');
  assert.equal(disyuntor.puedeEjecutar(), false);

  // Avanza el tiempo mas alla del enfriamiento -> pasa a SEMI_ABIERTO para una sonda
  relojActual += 5500;
  assert.equal(disyuntor.obtenerEstado(), 'SEMI_ABIERTO');
  assert.equal(disyuntor.puedeEjecutar(), true);
  // Una segunda peticion simultanea mientras la sonda sigue en curso se rechaza
  assert.equal(disyuntor.puedeEjecutar(), false);

  // La sonda responde con exito -> vuelve a CERRADO
  disyuntor.registrarExito();
  assert.equal(disyuntor.obtenerEstado(), 'CERRADO');
  assert.equal(disyuntor.puedeEjecutar(), true);
});
