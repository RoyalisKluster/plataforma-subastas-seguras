import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as amqp from 'amqplib';
import { ServicioAplicacionCatalogo } from '../../aplicacion/casos-uso/servicio-aplicacion-catalogo';

interface EventoSubastaCerrada {
  subastaId: string;
  bienId: string;
}

@Injectable()
export class ConsumidorAdjudicacionRabbitMQ implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ConsumidorAdjudicacionRabbitMQ.name);
  private connection?: amqp.ChannelModel;
  private channel?: amqp.Channel;

  constructor(private readonly servicioCatalogo: ServicioAplicacionCatalogo) {}

  async onApplicationBootstrap(): Promise<void> {
    const url = process.env.RABBITMQ_URL;
    if (!url) throw new Error('La variable RABBITMQ_URL es obligatoria.');
    this.connection = await amqp.connect(url);
    this.channel = await this.connection.createChannel();
    await this.channel.assertExchange('eventos.subastas', 'topic', { durable: true });
    const { queue } = await this.channel.assertQueue('identidad.subasta-cerrada', { durable: true });
    await this.channel.bindQueue(queue, 'eventos.subastas', 'subasta.cerrada.adjudicada');
    await this.channel.consume(queue, async (mensaje) => {
      if (!mensaje || !this.channel) return;
      try {
        const evento = JSON.parse(mensaje.content.toString()) as EventoSubastaCerrada;
        if (!evento.bienId) throw new Error('El evento de adjudicacion no contiene bienId.');
        await this.servicioCatalogo.cambiarEstadoBien(evento.bienId, 'ADJUDICADO');
        this.channel.ack(mensaje);
      } catch (error) {
        this.logger.error('No fue posible procesar subasta.cerrada.adjudicada.', error);
        this.channel.nack(mensaje, false, true);
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}
