package agtool

import (
	"context"
	"encoding/json"
	"reflect"
	"testing"

	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestMongoSortPreservesPriority(t *testing.T) {
	want := bson.D{{Key: "heartbeat_at", Value: -1}, {Key: "_id", Value: 1}}
	for name, payload := range map[string]string{
		"array":  `{"sort":[{"field":"heartbeat_at","direction":-1},{"field":"_id","direction":1}]}`,
		"object": `{"sort":{"heartbeat_at":-1,"_id":1}}`,
	} {
		t.Run(name, func(t *testing.T) {
			var many FindInput
			var one FindOneInput
			if err := json.Unmarshal([]byte(payload), &many); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal([]byte(payload), &one); err != nil {
				t.Fatal(err)
			}
			for _, input := range []MongoSort{many.Sort, one.Sort} {
				got, err := input.document()
				if err != nil || !reflect.DeepEqual(got, want) {
					t.Fatalf("排序文档 = %v, %v；期望 %v", got, err, want)
				}
			}
		})
	}
}

func TestMongoSortRejectsInvalidFields(t *testing.T) {
	for _, payload := range []string{
		`{"field":1,"field":-1}`,
		`[{"field":"","direction":1}]`,
		`[{"field":"field","direction":0}]`,
	} {
		var input MongoSort
		if err := json.Unmarshal([]byte(payload), &input); err != nil {
			t.Fatal(err)
		}
		if _, err := input.document(); err == nil {
			t.Errorf("无效排序 %s 未被拒绝", payload)
		}
	}
}

func TestMongoFindToolsExposeOrderedSort(t *testing.T) {
	ctx := context.Background()
	tools, err := (&Mongo{}).NewEinoTool(ctx, einox.NewBaseToolFactory(nil), einox.Session{})
	if err != nil {
		t.Fatal(err)
	}
	checked := 0
	for _, tool := range tools {
		info, err := tool.Info(ctx)
		if err != nil {
			t.Fatal(err)
		}
		if info.Name != "mongo_find" && info.Name != "mongo_find_one" {
			continue
		}
		schema, err := info.ParamsOneOf.ToJSONSchema()
		if err != nil {
			t.Fatal(err)
		}
		sort, ok := schema.Properties.Get("sort")
		if !ok || sort.Type != "array" {
			t.Fatalf("%s 的 sort 应为有序数组，得到 %v", info.Name, sort)
		}
		checked++
	}
	if checked != 2 {
		t.Fatalf("只找到 %d 个查询工具", checked)
	}
}
