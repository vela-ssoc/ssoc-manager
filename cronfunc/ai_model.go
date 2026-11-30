package cronfunc

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/robfig/cron/v3"
	"github.com/vela-ssoc/ssoc-common-mb/crontab"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type AIModel struct {
	pdb polydb.Sourcer
	cli *http.Client
	log *slog.Logger
}

func NewAIModel(pdb polydb.Sourcer, cli *http.Client, log *slog.Logger) *AIModel {
	return &AIModel{
		pdb: pdb,
		cli: cli,
		log: log,
	}
}

func (am *AIModel) Options() crontab.JobOptions {
	return crontab.JobOptions{
		ID:        "58aa03c974639bd8c8645fb7ad409bdc",
		Name:      "同步大模型公开信息",
		Expr:      "3 10 * * *",
		Immediate: true,
		Sched:     cron.Every(12 * time.Hour),
		Timeout:   30 * time.Second,
	}
}

func (am *AIModel) Execute(ctx context.Context) error {
	now := time.Now()
	destURL := "https://models.dev/models.json"

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, destURL, nil)
	if err != nil {
		return err
	}

	resp, err := am.cli.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	var dats map[string]*model.AIModel
	if err = json.NewDecoder(resp.Body).Decode(&dats); err != nil {
		return err
	}

	// 每 100 个一组 upsert
	const batchSize = 100
	mods := make([]mongo.WriteModel, 0, batchSize)
	for _, dat := range dats {
		id := dat.ID
		dat.UpdatedAt = now

		before, after, _ := strings.Cut(id, "/")
		dat.Organization = before
		dat.ModelName = strings.ToLower(after)

		filter := bson.M{"id": id}
		update := bson.M{"$set": dat, "$setOnInsert": bson.M{"created_at": now}}
		mod := mongo.NewUpdateOneModel().
			SetFilter(filter).
			SetUpdate(update).
			SetUpsert(true)
		mods = append(mods, mod)

		if len(mods) < batchSize {
			continue
		}

		if err = am.bulkWrite(ctx, mods); err != nil {
			am.log.Warn("批量写入大模型信息出错", "err", err)
			if err = ctx.Err(); err != nil {
				return err
			}
		}
		mods = mods[:0]
	}

	if err = am.bulkWrite(ctx, mods); err != nil {
		am.log.Warn("批量写入大模型信息出错", "err", err)
	}

	return nil
}

func (am *AIModel) bulkWrite(ctx context.Context, mods []mongo.WriteModel) error {
	if len(mods) == 0 {
		return nil
	}

	coll := am.pdb.MDB().AIModel()
	opt := options.BulkWrite().SetOrdered(false)
	_, err := coll.BulkWrite(ctx, mods, opt)

	return err
}
