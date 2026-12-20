package aplicacion

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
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
	clienteHTTP *http.Client
	urlSubastas string
}

func NuevoServicioAplicacionAutopuja(repo dominio.RepositorioAgentesPuerto) *ServicioAplicacionAutopuja {
	urlSubastas := os.Getenv("URL_SUBASTAS_PUJAS")
	if urlSubastas == "" {
		urlSubastas = "http://servicio-subastas-pujas:3002"
	}
	return &ServicioAplicacionAutopuja{
		repositorio: repo,
		clienteHTTP: &http.Client{Timeout: 5 * time.Second},
		urlSubastas: urlSubastas,
	}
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

type EventoPujaRegistrada struct {
	SubastaID        string  `json:"subastaId"`
	PostorID         string  `json:"postorId"`
	Monto            float64 `json:"monto"`
	IncrementoMinimo float64 `json:"incrementoMinimo"`
}

func (s *ServicioAplicacionAutopuja) ProcesarEventoPujaRegistrada(evento EventoPujaRegistrada) error {
	if evento.SubastaID == "" || evento.PostorID == "" || evento.Monto <= 0 || evento.IncrementoMinimo <= 0 {
		return errors.New("el evento de puja registrada contiene datos invalidos")
	}
	agentes, err := s.repositorio.ListarActivosPorSubasta(evento.SubastaID)
	if err != nil {
		return err
	}
	for _, agente := range agentes {
		if agente.UsuarioID == evento.PostorID || evento.Monto < agente.UltimaPujaEmitida {
			continue
		}
		monto, err := agente.CalcularSiguienteContrapuja(evento.PostorID, evento.Monto, evento.IncrementoMinimo)
		if errors.Is(err, dominio.ErrTopePresupuestoSuperado) {
			if guardarErr := s.repositorio.Guardar(agente); guardarErr != nil {
				return guardarErr
			}
			continue
		}
		if err != nil {
			return err
		}
		if err := s.enviarPuja(agente.SubastaID, agente.UsuarioID, monto); err != nil {
			return err
		}
		if err := s.repositorio.Guardar(agente); err != nil {
			return err
		}
	}
	return nil
}

func (s *ServicioAplicacionAutopuja) PausarAgentesPorFraude(subastaID string) error {
	return s.actualizarEstadoAgentes(subastaID, false)
}

func (s *ServicioAplicacionAutopuja) PausarAgentesPorCierre(subastaID string) error {
	return s.actualizarEstadoAgentes(subastaID, true)
}

func (s *ServicioAplicacionAutopuja) actualizarEstadoAgentes(subastaID string, cerrar bool) error {
	agentes, err := s.repositorio.ListarActivosPorSubasta(subastaID)
	if err != nil {
		return err
	}
	for _, agente := range agentes {
		if cerrar {
			agente.CancelarPorCierre()
		} else {
			agente.PausarPorFraude()
		}
		if err := s.repositorio.Guardar(agente); err != nil {
			return err
		}
	}
	return nil
}

func (s *ServicioAplicacionAutopuja) enviarPuja(subastaID, usuarioID string, monto float64) error {
	cuerpo, err := json.Marshal(map[string]any{
		"postorId": usuarioID,
		"monto":    monto,
		"origen":   "AGENTE_AUTOPUJA",
	})
	if err != nil {
		return err
	}
	url := fmt.Sprintf("%s/api/v1/subastas/%s/pujas", s.urlSubastas, subastaID)
	solicitud, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(cuerpo))
	if err != nil {
		return err
	}
	solicitud.Header.Set("Content-Type", "application/json")
	respuesta, err := s.clienteHTTP.Do(solicitud)
	if err != nil {
		return fmt.Errorf("no se pudo enviar la contrapuja: %w", err)
	}
	defer respuesta.Body.Close()
	if respuesta.StatusCode < http.StatusOK || respuesta.StatusCode >= http.StatusMultipleChoices {
		return fmt.Errorf("el servicio de subastas rechazo la contrapuja con HTTP %d", respuesta.StatusCode)
	}
	return nil
}
