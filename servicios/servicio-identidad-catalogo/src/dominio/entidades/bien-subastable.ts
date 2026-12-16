// ============================================================================
// CAPA DE DOMINIO PURO (DDD + ARQUITECTURA HEXAGONAL)
// Sin dependencias de NestJS, HTTP ni PostgreSQL.
// ============================================================================

export type EstadoBien = 'DISPONIBLE' | 'EN_SUBASTA' | 'ADJUDICADO';
export type CondicionBien = 'NUEVO' | 'SEMINUEVO' | 'COLECCION';
export type RolUsuario = 'COMPRADOR' | 'VENDEDOR' | 'AMBOS';

export class CorreoElectronicoInvalidoExcepcion extends Error {
  constructor(correo: string) {
    super(`El correo electronico '${correo}' no tiene un formato valido.`);
    this.name = 'CorreoElectronicoInvalidoExcepcion';
  }
}

export class CorreoElectronico {
  public readonly valor: string;

  constructor(correo: string) {
    const normalizado = correo.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizado)) {
      throw new CorreoElectronicoInvalidoExcepcion(correo);
    }
    this.valor = normalizado;
  }
}

export class Usuario {
  constructor(
    public readonly id: string,
    public readonly nombre: string,
    public readonly correo: CorreoElectronico,
    public readonly contrasenaHash: string,
    public readonly rol: RolUsuario,
    public readonly vendedorVerificado = false
  ) {}
}

export class EspecificacionVendedorVerificado {
  esSatisfechaPor(usuario: Usuario): boolean {
    return (usuario.rol === 'VENDEDOR' || usuario.rol === 'AMBOS') && usuario.vendedorVerificado;
  }
}

export class BienYaEnSubastaExcepcion extends Error {
  constructor(bienId: string) {
    super(`El bien fisico '${bienId}' ya se encuentra vinculado a una subasta activa o fue adjudicado.`);
    this.name = 'BienYaEnSubastaExcepcion';
  }
}

export class ValorTasacionInvalidoExcepcion extends Error {
  constructor(monto: number) {
    super(`El valor de tasacion base (${monto}) debe ser estrictamente mayor a cero.`);
    this.name = 'ValorTasacionInvalidoExcepcion';
  }
}

/** Objeto de Valor: ValorTasacion (Inmutable y autovalidado) */
export class ValorTasacion {
  public readonly monto: number;

  constructor(monto: number) {
    if (!Number.isFinite(monto) || monto <= 0) {
      throw new ValorTasacionInvalidoExcepcion(monto);
    }
    this.monto = Math.round(monto * 100) / 100;
  }
}

/** Raiz de Agregado: BienSubastable */
export class BienSubastable {
  constructor(
    public readonly id: string,
    public readonly titulo: string,
    public readonly descripcion: string,
    public readonly categoria: string,
    public readonly condicion: CondicionBien,
    public readonly tasacionBase: ValorTasacion,
    public readonly propietarioId: string,
    private estadoActual: EstadoBien = 'DISPONIBLE'
  ) {}

  public obtenerEstado(): EstadoBien {
    return this.estadoActual;
  }

  public reservarParaSubasta(): void {
    if (this.estadoActual !== 'DISPONIBLE') {
      throw new BienYaEnSubastaExcepcion(this.id);
    }
    this.estadoActual = 'EN_SUBASTA';
  }

  public marcarComoAdjudicado(): void {
    this.estadoActual = 'ADJUDICADO';
  }

  public liberarReserva(): void {
    if (this.estadoActual === 'ADJUDICADO') {
      throw new BienYaEnSubastaExcepcion(this.id);
    }
    this.estadoActual = 'DISPONIBLE';
  }
}
