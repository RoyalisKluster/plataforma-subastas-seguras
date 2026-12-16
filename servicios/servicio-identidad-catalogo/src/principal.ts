import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ControladorAutenticacion, ControladorCatalogo } from './infraestructura/adaptadores-entrada/controlador-catalogo';
import { ServicioAplicacionCatalogo } from './aplicacion/casos-uso/servicio-aplicacion-catalogo';
import { ServicioAutenticacion } from './aplicacion/casos-uso/servicio-autenticacion';
import { RepositorioBienesPostgres } from './infraestructura/adaptadores-salida/repositorio-bienes-postgres';
import { RepositorioUsuariosPostgres } from './infraestructura/adaptadores-salida/repositorio-usuarios-postgres';
import { ConsumidorAdjudicacionRabbitMQ } from './infraestructura/adaptadores-entrada/consumidor-adjudicacion-rabbitmq';
import { TOKEN_REPOSITORIO_BIENES } from './dominio/puertos/repositorio-bienes.puerto';
import { TOKEN_REPOSITORIO_USUARIOS } from './dominio/puertos/repositorio-usuarios.puerto';

@Module({
  controllers: [ControladorCatalogo, ControladorAutenticacion],
  providers: [
    ServicioAplicacionCatalogo,
    ServicioAutenticacion,
    ConsumidorAdjudicacionRabbitMQ,
    {
      provide: TOKEN_REPOSITORIO_BIENES,
      useClass: RepositorioBienesPostgres
    },
    {
      provide: TOKEN_REPOSITORIO_USUARIOS,
      useClass: RepositorioUsuariosPostgres
    }
  ]
})
class ModuloPrincipalCatalogo {}

async function arrancar() {
  const app = await NestFactory.create(ModuloPrincipalCatalogo);
  app.enableCors();
  app.enableShutdownHooks();
  const puerto = Number(process.env.PUERTO_IDENTIDAD_CATALOGO || 3001);
  await app.listen(puerto);
  console.log(`[IDENTIDAD-CATALOGO] Microservicio NestJS activo en puerto ${puerto}`);
}

arrancar();
