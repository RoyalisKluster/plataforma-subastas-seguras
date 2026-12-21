package infraestructura

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"

	"servicio-autopuja-agentes/interno/aplicacion"
	"servicio-autopuja-agentes/interno/dominio"
)

// RepositorioAgentesMemoria es un adaptador en memoria para pruebas locales.
type RepositorioAgentesMemoria struct {
	mu      sync.RWMutex
	agentes map[string]*dominio.AgenteAutopuja
}

type ResumenAgenteAutopuja struct {
	ID                string               `json:"id"`
	UsuarioID         string               `json:"usuarioId"`
	SubastaID         string               `json:"subastaId"`
	IncrementoPaso    float64              `json:"incrementoPaso"`
	Estado            dominio.EstadoAgente `json:"estado"`
	UltimaPujaEmitida float64              `json:"ultimaPujaEmitida"`
}

func resumirAgente(agente *dominio.AgenteAutopuja) ResumenAgenteAutopuja {
	return ResumenAgenteAutopuja{
		ID: agente.ID, UsuarioID: agente.UsuarioID, SubastaID: agente.SubastaID,
		IncrementoPaso: agente.IncrementoPaso, Estado: agente.Estado,
		UltimaPujaEmitida: agente.UltimaPujaEmitida,
	}
}

func NuevoRepositorioAgentesMemoria() *RepositorioAgentesMemoria {
	topeDemo, _ := dominio.NuevoTopePresupuesto(650.0, 25.0)
	demo := dominio.NuevoAgenteAutopuja("ag-demo-01", "usr-comprador-01", "sub-demo-01", topeDemo)
	return &RepositorioAgentesMemoria{
		agentes: map[string]*dominio.AgenteAutopuja{
			demo.ID: demo,
		},
	}
}

func (r *RepositorioAgentesMemoria) Guardar(agente *dominio.AgenteAutopuja) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.agentes[agente.ID] = agente
	return nil
}

func (r *RepositorioAgentesMemoria) ListarPorUsuario(usuarioID string) ([]*dominio.AgenteAutopuja, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	resultado := make([]*dominio.AgenteAutopuja, 0)
	for _, ag := range r.agentes {
		if usuarioID == "" || ag.UsuarioID == usuarioID {
			resultado = append(resultado, ag)
		}
	}
	return resultado, nil
}

func (r *RepositorioAgentesMemoria) ListarActivosPorSubasta(subastaID string) ([]*dominio.AgenteAutopuja, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	resultado := make([]*dominio.AgenteAutopuja, 0)
	for _, ag := range r.agentes {
		if ag.SubastaID == subastaID && ag.Estado == dominio.EstadoAgenteActivo {
			resultado = append(resultado, ag)
		}
	}
	return resultado, nil
}

// RegistrarRutasHTTP configura el adaptador primario REST en Go.
func RegistrarRutasHTTP(mux *http.ServeMux, servicio *aplicacion.ServicioAplicacionAutopuja) {
	mux.HandleFunc("/salud", func(w http.ResponseWriter, _ *http.Request) {
		responderJSON(w, http.StatusOK, map[string]string{
			"servicio":   "servicio-autopuja-agentes",
			"tecnologia": "Go (Golang) Hexagonal",
			"estado":     "ACTIVO",
		})
	})

	mux.HandleFunc("/api/v1/autopujas", func(w http.ResponseWriter, r *http.Request) {
		habilitarCORS(w)
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method == http.MethodGet {
			usuarioAutenticado := r.Header.Get("x-usuario-id")
			if usuarioAutenticado == "" {
				responderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Se requiere una identidad autenticada"})
				return
			}
			usuarioSolicitado := r.URL.Query().Get("usuarioId")
			if usuarioSolicitado != "" && usuarioSolicitado != usuarioAutenticado {
				responderJSON(w, http.StatusForbidden, map[string]string{"error": "Solo puedes consultar tus propios agentes"})
				return
			}
			lista, err := servicio.ListarPorUsuario(usuarioAutenticado)
			if err != nil {
				responderJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
			resultado := make([]ResumenAgenteAutopuja, 0, len(lista))
			for _, agente := range lista {
				resultado = append(resultado, resumirAgente(agente))
			}
			responderJSON(w, http.StatusOK, resultado)
			return
		}
		if r.Method == http.MethodPost {
			var cmd aplicacion.ComandoConfigurarAgente
			if err := json.NewDecoder(r.Body).Decode(&cmd); err != nil {
				responderJSON(w, http.StatusBadRequest, map[string]string{"error": "Cuerpo JSON invalido"})
				return
			}
			if cmd.UsuarioID == "" || cmd.SubastaID == "" {
				responderJSON(w, http.StatusBadRequest, map[string]string{"error": "usuarioId y subastaId son obligatorios"})
				return
			}
			usuarioAutenticado := r.Header.Get("x-usuario-id")
			if usuarioAutenticado == "" {
				responderJSON(w, http.StatusUnauthorized, map[string]string{"error": "Se requiere una identidad autenticada"})
				return
			}
			if cmd.UsuarioID != usuarioAutenticado {
				responderJSON(w, http.StatusForbidden, map[string]string{"error": "El agente debe pertenecer a la cuenta autenticada"})
				return
			}
			agente, err := servicio.ConfigurarAgente(cmd)
			if err != nil {
				responderJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
			responderJSON(w, http.StatusCreated, resumirAgente(agente))
			return
		}
		w.WriteHeader(http.StatusMethodNotAllowed)
	})

	mux.HandleFunc("/api/v1/autopujas/usuario/", func(w http.ResponseWriter, r *http.Request) {
		habilitarCORS(w)
		usuarioID := strings.TrimPrefix(r.URL.Path, "/api/v1/autopujas/usuario/")
		if r.Method != http.MethodGet {
			responderJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Metodo no permitido"})
			return
		}
		if usuarioID == "" || usuarioID != r.Header.Get("x-usuario-id") {
			responderJSON(w, http.StatusForbidden, map[string]string{"error": "Solo puedes consultar tus propios agentes"})
			return
		}
		lista, err := servicio.ListarPorUsuario(usuarioID)
		if err != nil {
			responderJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		resultado := make([]ResumenAgenteAutopuja, 0, len(lista))
		for _, agente := range lista {
			resultado = append(resultado, resumirAgente(agente))
		}
		responderJSON(w, http.StatusOK, resultado)
	})
}

func habilitarCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
}

func responderJSON(w http.ResponseWriter, codigo int, datos any) {
	habilitarCORS(w)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(codigo)
	_ = json.NewEncoder(w).Encode(datos)
}
