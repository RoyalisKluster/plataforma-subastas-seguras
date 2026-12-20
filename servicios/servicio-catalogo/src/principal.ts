import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ControladorCatalogo } from './infraestructura/adaptadores-entrada/controlador-catalogo';
import { ServicioAplicacionCatalogo } from './aplicacion/casos-uso/servicio-aplicacion-catalogo';
import { RepositorioBienesPostgres } from './infraestructura/adaptadores-salida/repositorio-bienes-postgres';
import { ConsumidorAdjudicacionRabbitMQ } from './infraestructura/adaptadores-entrada/consumidor-adjudicacion-rabbitmq';
import { TOKEN_REPOSITORIO_BIENES } from './dominio/puertos/repositorio-bienes.puerto';

@Module({
  controllers: [ControladorCatalogo],
  providers: [
    ServicioAplicacionCatalogo,
    ConsumidorAdjudicacionRabbitMQ,
    {
      provide: TOKEN_REPOSITORIO_BIENES,
      useClass: RepositorioBienesPostgres
    }
  ]
})
class ModuloPrincipalCatalogo {}

async function arrancar() {
  const app = await NestFactory.create(ModuloPrincipalCatalogo);
  app.enableCors();
  app.enableShutdownHooks();
  const puerto = Number(process.env.PUERTO_CATALOGO || 3001);
  await app.listen(puerto);
  console.log(`[CATALOGO] Microservicio NestJS activo en puerto ${puerto}`);
}

arrancar();
