package service

import (
	"context"
	"log/slog"
	"strings"

	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/repository"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type AIModel struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewAIModel(pdb polydb.Sourcer, log *slog.Logger) *AIModel {
	return &AIModel{
		pdb: pdb,
		log: log,
	}
}

func (am *AIModel) Page(ctx context.Context, param request.PageSizeKeyword) (*repository.Pages[model.AIModel], error) {
	fields := []string{"name", "model_name", "organization", "description", "family"}
	filter := param.RegexTo(nil, fields...)

	coll := am.pdb.MDB().AIModel()
	opt := options.Find().SetSort(bson.D{{Key: "model_name", Value: 1}})
	page, size := param.PSN()

	return coll.Page(ctx, filter, page, size, opt)
}

func (am *AIModel) Get(ctx context.Context, names []string) ([]*model.AIModel, error) {
	if len(names) == 0 {
		return nil, nil
	}

	inputs := make([]string, 0, len(names))
	for _, name := range names {
		inputs = append(inputs, strings.ToLower(name))
	}

	coll := am.pdb.MDB().AIModel()
	filter := bson.M{"model_name": bson.M{"$in": inputs}}

	return coll.Find(ctx, filter)
}
