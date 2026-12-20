import { createClient, RedisClientType } from 'redis';
import { randomUUID } from 'crypto';
import { BloqueoConcurrenciaPuerto } from '../../dominio/puertos/puertos-subasta';

export class BloqueoDistribuidoRedis implements BloqueoConcurrenciaPuerto {
  private readonly cliente: RedisClientType;

  constructor() {
    const url = process.env.REDIS_SUBASTAS_URL;
    if (!url) throw new Error('La variable REDIS_SUBASTAS_URL es obligatoria.');
    this.cliente = createClient({ url });
    this.cliente.on('error', (error: Error) => console.error('[SUBASTAS-REDIS] Error de conexion:', error));
  }

  async conectar(): Promise<void> {
    await this.cliente.connect();
  }

  async ejecutarConBloqueo<T>(subastaId: string, accion: () => Promise<T>): Promise<T> {
    const llave = `bloqueo:subasta:${subastaId}`;
    const token = randomUUID();
    const adquirido = await this.cliente.set(llave, token, { NX: true, PX: 15000 });
    if (adquirido !== 'OK') throw new Error('La subasta esta procesando otra puja; intente nuevamente.');
    try {
      return await accion();
    } finally {
      await this.cliente.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        { keys: [llave], arguments: [token] }
      );
    }
  }

  async cerrar(): Promise<void> {
    if (this.cliente.isOpen) await this.cliente.quit();
  }
}
