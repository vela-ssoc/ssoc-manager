package service

import (
	"context"
	"log/slog"
	"strings"
	"time"

	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"github.com/vela-ssoc/ssoc-manager/agentic/skillhub"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"go.mongodb.org/mongo-driver/v2/bson"
)

type AIChatSkill struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewAIChatSkill(pdb polydb.Sourcer, log *slog.Logger) *AIChatSkill {
	return &AIChatSkill{
		pdb: pdb,
		log: log,
	}
}

func (acs *AIChatSkill) List(ctx context.Context) ([]*model.AIChatSkill, error) {
	coll := acs.pdb.MDB().AIChatSkill()
	return coll.Find(ctx, bson.M{})
}

func (acs *AIChatSkill) Create(ctx context.Context, param request.AIChatSkillCreate, op model.Operator) error {
	md := strings.NewReader(param.Content)
	matter, err := skillhub.ParseMD[model.FrontMatter](md, 0)
	if err != nil {
		return err
	}

	now := time.Now()
	doc := &model.AIChatSkill{
		Enabled:     param.Enabled,
		FrontMatter: matter,
		Content:     param.Content,
		CreatedBy:   op,
		UpdatedBy:   op,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	coll := acs.pdb.MDB().AIChatSkill()
	_, err = coll.InsertOne(ctx, doc)

	return err
}

func (acs *AIChatSkill) Update(ctx context.Context, param request.AIChatSkillUpdate, op model.Operator) error {
	md := strings.NewReader(param.Content)
	matter, err := skillhub.ParseMD[model.FrontMatter](md, 0)
	if err != nil {
		return err
	}

	id := param.OID()
	now := time.Now()
	update := bson.M{"$set": bson.M{
		"enabled":      param.Enabled,
		"front_matter": matter,
		"content":      param.Content,
		"updated_by":   op,
		"updated_at":   now,
	}}
	coll := acs.pdb.MDB().AIChatSkill()
	_, err = coll.UpdateByID(ctx, id, update)

	return err
}

func (acs *AIChatSkill) Delete(ctx context.Context, id bson.ObjectID) error {
	coll := acs.pdb.MDB().AIChatSkill()
	_, err := coll.DeleteByID(ctx, id)
	return err
}
