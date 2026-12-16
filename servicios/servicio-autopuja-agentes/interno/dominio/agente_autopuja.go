package dominio

import (
	"errors"
	"math"
)

// ============================================================================
// CAPA DE DOMINIO PURO (GO - DDD + ARQUITECTURA HEXAGONAL)
// ============================================================================

var (
	ErrTopeMaximoInvalido      = errors.New("el monto maximo secreto del agente debe ser mayor a cero")
	ErrIncrementoInvalido      = errors.New("el incremento por paso del agente debe ser mayor a cero")
	ErrTopePresupuestoSuperado = errors.New("la contrapuja requerida supera el tope maximo configurado por el comprador")
	ErrAgenteInactivo          = errors.New("el agente de autopuja no se encuentra activo")
)

type EstadoAgente string

const (
	EstadoAgenteActivo             EstadoAgente = "ACTIVO"
	EstadoAgentePausadoPorFraude   EstadoAgente = "PAUSADO_POR_FRAUDE"
	EstadoAgenteAgotadoPresupuesto EstadoAgente = "TOPE_ALCANZADO"
	EstadoAgenteCancelado          EstadoAgente = "CANCELADO"
)

// TopePresupuesto representa un Objeto de Valor inmutable para el techo secreto del comprador.
type TopePresupuesto struct {
	MontoMaximo    float64
	IncrementoPaso float64
}

func NuevoTopePresupuesto(montoMaximo float64, incrementoPaso float64) (TopePresupuesto, error) {
	if math.IsNaN(montoMaximo) || math.IsInf(montoMaximo, 0) || montoMaximo <= 0 {
		return TopePresupuesto{}, ErrTopeMaximoInvalido
	}
	if math.IsNaN(incrementoPaso) || math.IsInf(incrementoPaso, 0) || incrementoPaso <= 0 {
		return TopePresupuesto{}, ErrIncrementoInvalido
	}
	return TopePresupuesto{
		MontoMaximo:    montoMaximo,
		IncrementoPaso: incrementoPaso,
	}, nil
}

// AgenteAutopuja es la Raiz de Agregado para Proxy Bidding (Opcion C).
type AgenteAutopuja struct {
	ID                 string          `json:"id" bson:"_id"`
	UsuarioID          string          `json:"usuarioId" bson:"usuarioId"`
	SubastaID          string          `json:"subastaId" bson:"subastaId"`
	Presupuesto        TopePresupuesto `json:"-" bson:"presupuesto"`
	MontoMaximoSecreto float64         `json:"montoMaximoSecreto" bson:"montoMaximoSecreto"`
	IncrementoPaso     float64         `json:"incrementoPaso" bson:"incrementoPaso"`
	Estado             EstadoAgente    `json:"estado" bson:"estado"`
	UltimaPujaEmitida  float64         `json:"ultimaPujaEmitida" bson:"ultimaPujaEmitida"`
}

func (a *AgenteAutopuja) PausarPorFraude() {
	if a.Estado == EstadoAgenteActivo {
		a.Estado = EstadoAgentePausadoPorFraude
	}
}

func (a *AgenteAutopuja) CancelarPorCierre() {
	if a.Estado == EstadoAgenteActivo {
		a.Estado = EstadoAgenteCancelado
	}
}

func NuevoAgenteAutopuja(id, usuarioID, subastaID string, tope TopePresupuesto) *AgenteAutopuja {
	return &AgenteAutopuja{
		ID:                 id,
		UsuarioID:          usuarioID,
		SubastaID:          subastaID,
		Presupuesto:        tope,
		MontoMaximoSecreto: tope.MontoMaximo,
		IncrementoPaso:     tope.IncrementoPaso,
		Estado:             EstadoAgenteActivo,
		UltimaPujaEmitida:  0,
	}
}

// CalcularSiguienteContrapuja aplica las reglas del dominio cuando otro usuario supera la puja.
func (a *AgenteAutopuja) CalcularSiguienteContrapuja(postorLiderID string, montoActual float64, incrementoMinimoSubasta float64) (float64, error) {
	if a.Estado != EstadoAgenteActivo {
		return 0, ErrAgenteInactivo
	}
	// Evitar que el agente compita contra el mismo usuario propietario
	if postorLiderID == a.UsuarioID {
		return 0, errors.New("el propietario del agente ya lidera la subasta")
	}

	paso := a.Presupuesto.IncrementoPaso
	if paso < incrementoMinimoSubasta {
		paso = incrementoMinimoSubasta
	}

	nuevoMonto := montoActual + paso
	if nuevoMonto > a.Presupuesto.MontoMaximo {
		a.Estado = EstadoAgenteAgotadoPresupuesto
		return 0, ErrTopePresupuestoSuperado
	}

	a.UltimaPujaEmitida = nuevoMonto
	return nuevoMonto, nil
}

// RepositorioAgentesPuerto define el puerto secundario de persistencia.
type RepositorioAgentesPuerto interface {
	Guardar(agente *AgenteAutopuja) error
	ListarPorUsuario(usuarioID string) ([]*AgenteAutopuja, error)
	ListarActivosPorSubasta(subastaID string) ([]*AgenteAutopuja, error)
}
