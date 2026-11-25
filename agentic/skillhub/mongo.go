package skillhub

import (
	"context"
	"log/slog"

	"github.com/cloudwego/eino/adk/middlewares/skill"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type MongoBackend struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewMongoBackend(pdb polydb.Sourcer, log *slog.Logger) *MongoBackend {
	return &MongoBackend{pdb: pdb, log: log}
}

func (mb *MongoBackend) List(ctx context.Context) ([]skill.FrontMatter, error) {
	coll := mb.pdb.MDB().AIChatSkill()
	opts := options.Find().SetProjection(bson.M{"front_matter": 1})
	dats, err := coll.Find(ctx, bson.M{"enabled": true}, opts)
	if err != nil {
		return nil, err
	}

	fms := make([]skill.FrontMatter, 0, len(dats))
	for _, dat := range dats {
		d := dat.FrontMatter
		fm := skill.FrontMatter{Name: d.Name, Description: d.Description}
		fms = append(fms, fm)
	}

	return fms, nil
}

func (mb *MongoBackend) Get(ctx context.Context, name string) (skill.Skill, error) {
	coll := mb.pdb.MDB().AIChatSkill()
	dat, err := coll.FindOne(ctx, bson.M{"front_matter.name": name, "enabled": true})
	if err != nil {
		return skill.Skill{}, err
	}

	d := dat.FrontMatter
	skl := skill.Skill{
		Name:        name,
		Description: d.Description,
		Content:     dat.Content,
	}

	return skl, nil
}
