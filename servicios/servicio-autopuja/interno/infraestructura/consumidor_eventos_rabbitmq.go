package infraestructura

import (
	"context"
	"encoding/json"
	"errors"
	"log"

	"servicio-autopuja-agentes/interno/aplicacion"

	amqp "github.com/rabbitmq/amqp091-go"
)

type eventoRabbit struct {
	TipoEvento       string  `json:"tipoEvento"`
	SubastaID        string  `json:"subastaId"`
	PostorID         string  `json:"postorId"`
	Monto            float64 `json:"monto"`
	IncrementoMinimo float64 `json:"incrementoMinimo"`
}

func EscucharEventosRabbitMQ(ctx context.Context, url string, servicio *aplicacion.ServicioAplicacionAutopuja) error {
	if url == "" {
		return errors.New("la variable RABBITMQ_URL es obligatoria")
	}
	conexion, err := amqp.Dial(url)
	if err != nil {
		return err
	}
	canal, err := conexion.Channel()
	if err != nil {
		_ = conexion.Close()
		return err
	}
	if err := canal.ExchangeDeclare("eventos.subastas", "topic", true, false, false, false, nil); err != nil {
		_ = canal.Close()
		_ = conexion.Close()
		return err
	}
	if err := canal.Qos(1, 0, false); err != nil {
		_ = canal.Close()
		_ = conexion.Close()
		return err
	}
	cola, err := canal.QueueDeclare("autopuja.eventos", true, false, false, false, nil)
	if err != nil {
		_ = canal.Close()
		_ = conexion.Close()
		return err
	}
	for _, clave := range []string{
		"subasta.puja.registrada",
		"antifraude.alerta.congelamiento",
		"subasta.cerrada.adjudicada",
	} {
		if err := canal.QueueBind(cola.Name, clave, "eventos.subastas", false, nil); err != nil {
			_ = canal.Close()
			_ = conexion.Close()
			return err
		}
	}
	mensajes, err := canal.Consume(cola.Name, "", false, false, false, false, nil)
	if err != nil {
		_ = canal.Close()
		_ = conexion.Close()
		return err
	}
	go func() {
		defer canal.Close()
		defer conexion.Close()
		for {
			select {
			case <-ctx.Done():
				return
			case mensaje, abierto := <-mensajes:
				if !abierto {
					log.Print("[AUTOPUJA-RABBITMQ] El canal de consumo se cerro.")
					return
				}
				var evento eventoRabbit
				if err := json.Unmarshal(mensaje.Body, &evento); err != nil {
					log.Printf("[AUTOPUJA-RABBITMQ] Evento JSON invalido: %v", err)
					_ = mensaje.Nack(false, false)
					continue
				}
				err := procesarEvento(evento, servicio)
				if err != nil {
					log.Printf("[AUTOPUJA-RABBITMQ] Error procesando %s: %v", evento.TipoEvento, err)
					_ = mensaje.Nack(false, true)
					continue
				}
				_ = mensaje.Ack(false)
			}
		}
	}()
	return nil
}

func procesarEvento(evento eventoRabbit, servicio *aplicacion.ServicioAplicacionAutopuja) error {
	switch evento.TipoEvento {
	case "subasta.puja.registrada":
		return servicio.ProcesarEventoPujaRegistrada(aplicacion.EventoPujaRegistrada{
			SubastaID: evento.SubastaID, PostorID: evento.PostorID,
			Monto: evento.Monto, IncrementoMinimo: evento.IncrementoMinimo,
		})
	case "antifraude.alerta.congelamiento":
		if evento.SubastaID == "" {
			return errors.New("la alerta antifraude no contiene subastaId")
		}
		return servicio.PausarAgentesPorFraude(evento.SubastaID)
	case "subasta.cerrada.adjudicada":
		if evento.SubastaID == "" {
			return errors.New("el cierre de subasta no contiene subastaId")
		}
		return servicio.PausarAgentesPorCierre(evento.SubastaID)
	default:
		return errors.New("tipo de evento no soportado")
	}
}
