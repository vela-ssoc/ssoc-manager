package agtool

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/repository"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/event"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"go.mongodb.org/mongo-driver/v2/x/mongo/driver/drivertest"
)

func TestMongoOrdinaryCursorReadsMultipleBatches(t *testing.T) {
	for _, operation := range []string{"find", "aggregate"} {
		t.Run(operation, func(t *testing.T) {
			const timeout = 2 * time.Second
			commands := make([]string, 0, 2)
			opts := options.Client().SetMonitor(&event.CommandMonitor{
				Started: func(ctx context.Context, cmd *event.CommandStartedEvent) {
					if cmd.CommandName != operation && cmd.CommandName != "getMore" {
						return
					}
					commands = append(commands, cmd.CommandName)
					if deadline, ok := ctx.Deadline(); !ok || time.Until(deadline) > timeout {
						t.Errorf("%s 未继承配置的查询超时", cmd.CommandName)
					}
					if cmd.CommandName == "getMore" && cmd.Command.Lookup("maxTimeMS").Type != 0 {
						t.Errorf("普通游标的 getMore 不应携带 maxTimeMS: %s", cmd.Command)
					}
				},
			})
			opts.Deployment = drivertest.NewMockDeployment(
				mongoCursorResponse(1, "firstBatch", "first"),
				mongoCursorResponse(0, "nextBatch", "second"),
			)
			client, err := mongo.Connect(opts)
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = client.Disconnect(context.Background()) })
			pdb := polydb.NewSource(repository.NewBaseDB(client.Database("test"), nil), nil)
			tools := NewMongo(pdb, MongoOptions{
				Models:  []repository.CollectionInfer{model.Agent{}},
				Timeout: timeout,
			})

			var docs []bson.M
			if operation == "find" {
				out, err := tools.find(context.Background(), FindInput{Collection: "agent", Limit: 2})
				if err != nil {
					t.Fatal(err)
				}
				docs = out.Documents
			} else {
				out, err := tools.aggregate(context.Background(), AggregateInput{
					Collection: "agent",
					Pipeline:   []map[string]any{{"$match": bson.M{}}},
				})
				if err != nil {
					t.Fatal(err)
				}
				docs = out.Documents
			}
			if len(docs) != 2 || docs[0]["name"] != "first" || docs[1]["name"] != "second" {
				t.Fatalf("未读完两个批次：%v", docs)
			}
			if !slices.Equal(commands, []string{operation, "getMore"}) {
				t.Fatalf("MongoDB 命令顺序不符合预期：%v", commands)
			}
		})
	}
}

func mongoCursorResponse(id int64, batch, name string) bson.D {
	return bson.D{
		{Key: "ok", Value: 1},
		{Key: "cursor", Value: bson.D{
			{Key: "id", Value: id},
			{Key: "ns", Value: "test.agent"},
			{Key: batch, Value: bson.A{bson.D{{Key: "name", Value: name}}}},
		}},
	}
}
