package aplicacion

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"servicio-autopuja-agentes/interno/dominio"
)

type repositorioAgentesPrueba struct {
	agentes []*dominio.AgenteAutopuja
}

func (r *repositorioAgentesPrueba) Guardar(agente *dominio.AgenteAutopuja) error {
	for indice, existente := range r.agentes {
		if existente.ID == agente.ID {
			r.agentes[indice] = agente
			return nil
		}
	}
	r.agentes = append(r.agentes, agente)
	return nil
}

func (r *repositorioAgentesPrueba) ListarPorUsuario(usuarioID string) ([]*dominio.AgenteAutopuja, error) {
	return r.agentes, nil
}

func (r *repositorioAgentesPrueba) ListarActivosPorSubasta(subastaID string) ([]*dominio.AgenteAutopuja, error) {
	resultado := make([]*dominio.AgenteAutopuja, 0)
	for _, agente := range r.agentes {
		if agente.SubastaID == subastaID && agente.Estado == dominio.EstadoAgenteActivo {
			resultado = append(resultado, agente)
		}
	}
	return resultado, nil
}

func TestProcesarEventoPujaRegistradaEmiteContrapuja(t *testing.T) {
	var montoEnviado float64
	servidor := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/v1/subastas/sub-1/pujas" {
			t.Errorf("solicitud inesperada: %s %s", r.Method, r.URL.Path)
		}
		var cuerpo struct {
			PostorID string  `json:"postorId"`
			Monto    float64 `json:"monto"`
			Origen   string  `json:"origen"`
		}
		if err := json.NewDecoder(r.Body).Decode(&cuerpo); err != nil {
			t.Errorf("no se pudo leer la puja: %v", err)
		}
		if cuerpo.PostorID != "usr-auto" || cuerpo.Origen != "AGENTE_AUTOPUJA" {
			t.Errorf("datos inesperados en la puja: %+v", cuerpo)
		}
		montoEnviado = cuerpo.Monto
		w.WriteHeader(http.StatusCreated)
	}))
	defer servidor.Close()
	t.Setenv("URL_SUBASTAS_PUJAS", servidor.URL)

	tope, err := dominio.NuevoTopePresupuesto(150, 10)
	if err != nil {
		t.Fatal(err)
	}
	agente := dominio.NuevoAgenteAutopuja("ag-1", "usr-auto", "sub-1", tope)
	repositorio := &repositorioAgentesPrueba{agentes: []*dominio.AgenteAutopuja{agente}}
	servicio := NuevoServicioAplicacionAutopuja(repositorio)

	err = servicio.ProcesarEventoPujaRegistrada(EventoPujaRegistrada{
		SubastaID: "sub-1", PostorID: "usr-otro", Monto: 100, IncrementoMinimo: 5,
	})
	if err != nil {
		t.Fatal(err)
	}
	if montoEnviado != 110 || agente.UltimaPujaEmitida != 110 {
		t.Fatalf("se esperaba una contrapuja de 110; recibida=%v almacenada=%v", montoEnviado, agente.UltimaPujaEmitida)
	}
}

func TestPausarAgentesPorFraude(t *testing.T) {
	tope, err := dominio.NuevoTopePresupuesto(100, 5)
	if err != nil {
		t.Fatal(err)
	}
	agente := dominio.NuevoAgenteAutopuja("ag-1", "usr-auto", "sub-1", tope)
	repositorio := &repositorioAgentesPrueba{agentes: []*dominio.AgenteAutopuja{agente}}
	servicio := NuevoServicioAplicacionAutopuja(repositorio)

	if err := servicio.PausarAgentesPorFraude("sub-1"); err != nil {
		t.Fatal(err)
	}
	if agente.Estado != dominio.EstadoAgentePausadoPorFraude {
		t.Fatalf("estado esperado %q, recibido %q", dominio.EstadoAgentePausadoPorFraude, agente.Estado)
	}
}
