import * as amqp from 'amqplib';
import { PublicadorEventosSubastaPuerto } from '../../dominio/puertos/puertos-subasta';

export class PublicadorEventosRabbitMQ implements PublicadorEventosSubastaPuerto {
  private connection?: amqp.ChannelModel;
  private channel?: amqp.ConfirmChannel;

  async conectar(): Promise<void> {
    const url = process.env.RABBITMQ_URL;
    if (!url) throw new Error('La variable RABBITMQ_URL es obligatoria.');
    this.connection = await amqp.connect(url);
    this.channel = await this.connection.createConfirmChannel();
    await this.channel.assertExchange('eventos.subastas', 'topic', { durable: true });
  }

  async publicarEvento(tipoEvento: string, datos: Record<string, unknown>): Promise<void> {
    if (!this.channel) throw new Error('El publicador RabbitMQ no esta conectado.');
    await new Promise<void>((resolve, reject) => {
      this.channel!.publish(
        'eventos.subastas',
        tipoEvento,
        Buffer.from(JSON.stringify({ ...datos, tipoEvento, fechaEvento: new Date().toISOString() })),
        { persistent: true, contentType: 'application/json' },
        (error) => error ? reject(error) : resolve()
      );
    });
  }

  async consumirAlertasCongelamiento(procesar: (evento: { subastaId: string }) => Promise<void>): Promise<void> {
    if (!this.channel) throw new Error('El publicador RabbitMQ no esta conectado.');
    const { queue } = await this.channel.assertQueue('subastas.alerta-congelamiento', { durable: true });
    await this.channel.bindQueue(queue, 'eventos.subastas', 'antifraude.alerta.congelamiento');
    await this.channel.consume(queue, async (mensaje) => {
      if (!mensaje || !this.channel) return;
      try {
        const evento = JSON.parse(mensaje.content.toString()) as { subastaId?: string };
        if (!evento.subastaId) throw new Error('La alerta antifraude no contiene subastaId.');
        await procesar({ subastaId: evento.subastaId });
        this.channel.ack(mensaje);
      } catch (error) {
        console.error('[SUBASTAS-RABBITMQ] No fue posible procesar alerta antifraude:', error);
        this.channel.nack(mensaje, false, true);
      }
    });
  }

  async cerrar(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}
