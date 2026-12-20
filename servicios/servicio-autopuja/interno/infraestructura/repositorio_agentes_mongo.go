package infraestructura

import (
	"context"
	"errors"
	"time"

	"servicio-autopuja-agentes/interno/dominio"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type RepositorioAgentesMongo struct {
	coleccion *mongo.Collection
}

func NuevoRepositorioAgentesMongo(ctx context.Context, url, nombreBD string) (*RepositorioAgentesMongo, *mongo.Client, error) {
	if url == "" || nombreBD == "" {
		return nil, nil, errors.New("BD_AUTOPUJAS_URL y BD_AUTOPUJAS_NOMBRE son obligatorias")
	}
	ctxConexion, cancelar := context.WithTimeout(ctx, 10*time.Second)
	defer cancelar()
	cliente, err := mongo.Connect(ctxConexion, options.Client().ApplyURI(url))
	if err != nil {
		return nil, nil, err
	}
	if err := cliente.Ping(ctxConexion, nil); err != nil {
		_ = cliente.Disconnect(context.Background())
		return nil, nil, err
	}
	return &RepositorioAgentesMongo{
		coleccion: cliente.Database(nombreBD).Collection("agentes_autopuja"),
	}, cliente, nil
}

func (r *RepositorioAgentesMongo) Guardar(agente *dominio.AgenteAutopuja) error {
	ctx, cancelar := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelar()
	_, err := r.coleccion.ReplaceOne(ctx, bson.M{"_id": agente.ID}, agente, options.Replace().SetUpsert(true))
	return err
}

func (r *RepositorioAgentesMongo) ListarPorUsuario(usuarioID string) ([]*dominio.AgenteAutopuja, error) {
	filtro := bson.M{}
	if usuarioID != "" {
		filtro["usuarioId"] = usuarioID
	}
	return r.listar(filtro)
}

func (r *RepositorioAgentesMongo) ListarActivosPorSubasta(subastaID string) ([]*dominio.AgenteAutopuja, error) {
	return r.listar(bson.M{"subastaId": subastaID, "estado": dominio.EstadoAgenteActivo})
}

func (r *RepositorioAgentesMongo) listar(filtro bson.M) ([]*dominio.AgenteAutopuja, error) {
	ctx, cancelar := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancelar()
	cursor, err := r.coleccion.Find(ctx, filtro)
	if err != nil {
		return nil, err
	}
	defer cursor.Close(ctx)
	resultado := make([]*dominio.AgenteAutopuja, 0)
	if err := cursor.All(ctx, &resultado); err != nil {
		return nil, err
	}
	return resultado, nil
}
