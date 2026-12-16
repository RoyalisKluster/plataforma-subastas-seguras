package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"servicio-autopuja-agentes/interno/aplicacion"
	"servicio-autopuja-agentes/interno/infraestructura"
)

func main() {
	puerto := os.Getenv("PUERTO_AUTOPUJA_AGENTES")
	if puerto == "" {
		puerto = "3004"
	}
	nombreBD := os.Getenv("BD_AUTOPUJAS_NOMBRE")
	if nombreBD == "" {
		nombreBD = "bd_autopujas_agentes"
	}

	ctx, cancelar := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancelar()
	repositorio, clienteMongo, err := infraestructura.NuevoRepositorioAgentesMongo(
		ctx, os.Getenv("BD_AUTOPUJAS_URL"), nombreBD,
	)
	if err != nil {
		log.Fatalf("No fue posible conectar con MongoDB: %v", err)
	}
	defer func() {
		if err := clienteMongo.Disconnect(context.Background()); err != nil {
			log.Printf("Error cerrando conexion MongoDB: %v", err)
		}
	}()

	servicio := aplicacion.NuevoServicioAplicacionAutopuja(repositorio)
	if err := infraestructura.EscucharEventosRabbitMQ(ctx, os.Getenv("RABBITMQ_URL"), servicio); err != nil {
		log.Fatalf("No fue posible iniciar el consumidor RabbitMQ: %v", err)
	}

	mux := http.NewServeMux()
	infraestructura.RegistrarRutasHTTP(mux, servicio)
	servidor := &http.Server{
		Addr:              fmt.Sprintf(":%s", puerto),
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	errorServidor := make(chan error, 1)
	go func() {
		log.Printf("[AUTOPUJA-AGENTES] Microservicio Go activo en puerto %s", puerto)
		if err := servidor.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errorServidor <- err
		}
	}()
	select {
	case <-ctx.Done():
	case err := <-errorServidor:
		log.Printf("Error fatal en servidor Go: %v", err)
	}
	if err := servidor.Shutdown(context.Background()); err != nil {
		log.Printf("Error apagando servidor HTTP: %v", err)
	}
}
