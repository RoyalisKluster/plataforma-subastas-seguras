package aplicacion

import (
	"fmt"
	"time"

	"servicio-autopuja-agentes/interno/dominio"
)

type ComandoConfigurarAgente struct {
	UsuarioID          string  `json:"usuarioId"`
	SubastaID          string  `json:"subastaId"`
	MontoMaximoSecreto float64 `json:"montoMaximoSecreto"`
	IncrementoPaso     float64 `json:"incrementoPaso"`
}

// ServicioAplicacionAutopuja coordina los casos de uso del contexto Proxy Bidding.
type ServicioAplicacionAutopuja struct {
	repositorio dominio.RepositorioAgentesPuerto
}

func NuevoServicioAplicacionAutopuja(repo dominio.RepositorioAgentesPuerto) *ServicioAplicacionAutopuja {
	return &ServicioAplicacionAutopuja{repositorio: repo}
}

func (s *ServicioAplicacionAutopuja) ConfigurarAgente(cmd ComandoConfigurarAgente) (*dominio.AgenteAutopuja, error) {
	tope, err := dominio.NuevoTopePresupuesto(cmd.MontoMaximoSecreto, cmd.IncrementoPaso)
	if err != nil {
		return nil, err
	}
	id := fmt.Sprintf("ag-%d", time.Now().UnixNano())
	agente := dominio.NuevoAgenteAutopuja(id, cmd.UsuarioID, cmd.SubastaID, tope)
	if err := s.repositorio.Guardar(agente); err != nil {
		return nil, err
	}
	return agente, nil
}

func (s *ServicioAplicacionAutopuja) ListarPorUsuario(usuarioID string) ([]*dominio.AgenteAutopuja, error) {
	return s.repositorio.ListarPorUsuario(usuarioID)
}

// TODO [Integrante 1]: Implementar caso de uso `ProcesarEventoPujaRegistrada` que obtenga los agentes
// activos de `subastaId`, invoque `CalcularSiguienteContrapuja` y envie peticion HTTP POST hacia
// `servicio-subastas-pujas` con origen = "AGENTE_AUTOPUJA", ademas de pausar agentes ante alerta de fraude.
