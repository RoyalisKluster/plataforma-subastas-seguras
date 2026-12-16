import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ControladorCatalogo } from './infraestructura/adaptadores-entrada/controlador-catalogo';
import { ServicioAplicacionCatalogo } from './aplicacion/casos-uso/servicio-aplicacion-catalogo';
import { RepositorioBienesMemoria } from './infraestructura/adaptadores-salida/repositorio-bienes-memoria';
import { TOKEN_REPOSITORIO_BIENES } from './dominio/puertos/repositorio-bienes.puerto';

@Module({
  controllers: [ControladorCatalogo],
  providers: [
    ServicioAplicacionCatalogo,
    {
      provide: TOKEN_REPOSITORIO_BIENES,
      useClass: RepositorioBienesMemoria
    }
  ]
})
class ModuloPrincipalCatalogo {}

async function arrancar() {
  const app = await NestFactory.create(ModuloPrincipalCatalogo);
  app.enableCors();
  const puerto = Number(process.env.PUERTO_IDENTIDAD_CATALOGO || 3001);
  await app.listen(puerto);
  console.log(`[IDENTIDAD-CATALOGO] Microservicio NestJS activo en puerto ${puerto}`);
}

arrancar();
