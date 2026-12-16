package main

import (
	"fmt"
	"log"
	"net/http"
	"os"

	"servicio-autopuja-agentes/interno/aplicacion"
	"servicio-autopuja-agentes/interno/infraestructura"
)

func main() {
	puerto := os.Getenv("PUERTO_AUTOPUJA_AGENTES")
	if puerto == "" {
		puerto = "3004"
	}

	repositorio := infraestructura.NuevoRepositorioAgentesMemoria()
	servicio := aplicacion.NuevoServicioAplicacionAutopuja(repositorio)

	mux := http.NewServeMux()
	infraestructura.RegistrarRutasHTTP(mux, servicio)

	direccion := fmt.Sprintf(":%s", puerto)
	log.Printf("[AUTOPUJA-AGENTES] Microservicio Go activo en puerto %s", puerto)
	if err := http.ListenAndServe(direccion, mux); err != nil {
		log.Fatalf("Error fatal en servidor Go: %v", err)
	}
}
