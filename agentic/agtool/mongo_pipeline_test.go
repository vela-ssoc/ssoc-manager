package agtool

import (
	"context"
	"strings"
	"testing"

	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestPreparePipelineAppendsLimit(t *testing.T) {
	pipeline, err := preparePipeline([]map[string]any{{"$match": bson.M{}}})
	if err != nil {
		t.Fatal(err)
	}
	if len(pipeline) != 2 {
		t.Fatalf("应自动补一个 $limit，实际管道：%v", pipeline)
	}
	if limit, ok := pipeline[1]["$limit"].(int); !ok || limit != maxAggregateDocs {
		t.Fatalf("自动补充的 $limit 不正确：%v", pipeline[1])
	}
}

func TestPreparePipelineClampsLargeLimit(t *testing.T) {
	pipeline, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$limit": 5000},
	})
	if err != nil {
		t.Fatal(err)
	}
	if limit := pipeline[len(pipeline)-1]["$limit"]; limit != maxAggregateDocs {
		t.Fatalf("$limit 应被收敛到 %d，实际 %v", maxAggregateDocs, limit)
	}
}

func TestPreparePipelineKeepsSmallLimit(t *testing.T) {
	pipeline, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$limit": 20},
	})
	if err != nil {
		t.Fatal(err)
	}
	if limit := pipeline[len(pipeline)-1]["$limit"]; limit != 20 {
		t.Fatalf("较小的 $limit 不应被改写，实际 %v", limit)
	}
}

func TestPreparePipelineRejectsUnknownDateExpression(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$group": map[string]any{
			"_id":   map[string]any{"$date": "$heartbeat_at"},
			"count": map[string]any{"$sum": 1},
		}},
	})
	if err == nil {
		t.Fatal("$date 不是聚合表达式，应该报错")
	}
	msg := err.Error()
	if !strings.Contains(msg, "$date") || !strings.Contains(msg, "$dateToString") {
		t.Fatalf("错误信息应指出 $date 并给出替代写法，实际：%s", msg)
	}
}

func TestPreparePipelineAllowsDateToString(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$group": map[string]any{
			"_id": map[string]any{
				"$dateToString": map[string]any{"format": "%Y-%m-%d", "date": "$disconnected_at"},
			},
			"count": map[string]any{"$sum": 1},
		}},
		{"$sort": map[string]any{"count": -1}},
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestPreparePipelineRejectsWriteStage(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$out": "copy"},
	})
	if err == nil || !strings.Contains(err.Error(), "只读") {
		t.Fatalf("写阶段应被拒绝并说明原因，实际：%v", err)
	}
}

func TestPreparePipelineRejectsUnknownStage(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$foo": 1},
	})
	if err == nil || !strings.Contains(err.Error(), "不支持的阶段") {
		t.Fatalf("未知阶段应给出可用阶段提示，实际：%v", err)
	}
}

func TestPreparePipelineRejectsMultiKeyStage(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}, "$limit": 10},
	})
	if err == nil {
		t.Fatal("一个阶段只能有一个操作符键")
	}
}

func TestPreparePipelineRejectsStringSortDirection(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$sort": map[string]any{"heartbeat_at": "desc"}},
	})
	if err == nil || !strings.Contains(err.Error(), "1 或 -1") {
		t.Fatalf("排序方向必须是数字，实际：%v", err)
	}
}

func TestDisallowedCollectionReturnsMessage(t *testing.T) {
	mgo := &Mongo{colls: map[string]CollectionInfo{}}

	out, err := mgo.find(context.Background(), FindInput{Collection: "secret", Limit: 1})
	if err != nil {
		t.Fatalf("不允许的集合不应返回 error：%v", err)
	}
	if !strings.Contains(out.Error, "secret") {
		t.Fatalf("应说明被拒绝的集合，实际：%q", out.Error)
	}
}

func TestPreparePipelineAppendsLimitToFacet(t *testing.T) {
	pipeline, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$facet": map[string]any{
			"by_status": []any{
				map[string]any{"$group": map[string]any{"_id": "$status", "count": map[string]any{"$sum": 1}}},
			},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}

	facets, ok := pipeline[1]["$facet"].(map[string]any)
	if !ok {
		t.Fatalf("facet 结构被破坏：%v", pipeline[1])
	}
	stages, err := toStages(facets["by_status"])
	if err != nil {
		t.Fatal(err)
	}
	if len(stages) != 2 {
		t.Fatalf("facet 子管道应补 $limit，实际：%v", stages)
	}
	if limit := stages[1]["$limit"]; limit != maxAggregateDocs {
		t.Fatalf("facet 子管道 $limit 应为 %d，实际 %v", maxAggregateDocs, limit)
	}
}

func TestPreparePipelineValidatesFacetSubPipeline(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$facet": map[string]any{
			"by_status": []any{
				map[string]any{"$group": map[string]any{
					"_id":   "$status",
					"count": map[string]any{"$sum": 1},
				}},
			},
			"bad": []any{
				map[string]any{"$group": map[string]any{
					"_id": map[string]any{"$date": "$created_at"},
				}},
			},
		}},
	})
	if err == nil || !strings.Contains(err.Error(), "$date") {
		t.Fatalf("facet 子管道也应校验表达式，实际：%v", err)
	}
}

func TestValidateQueryAcceptsCommonOperators(t *testing.T) {
	filter := map[string]any{
		"status":       map[string]any{"$in": []any{0, 1}},
		"heartbeat_at": map[string]any{"$gte": "2026-11-01T00:00:00Z"},
		"machine_id":   map[string]any{"$regex": "^ab"},
		"tags":         map[string]any{"$elemMatch": map[string]any{"name": "生产"}},
		"$or": []any{
			map[string]any{"broker.slug": "local-dev"},
			map[string]any{"unload": true},
		},
		"$expr": map[string]any{
			"$lt": []any{"$heartbeat_at", "$$NOW"},
		},
	}
	if err := validateQuery("filter", filter); err != nil {
		t.Fatal(err)
	}
}

func TestValidateQueryRejectsUnknownOperator(t *testing.T) {
	filter := map[string]any{"status": map[string]any{"$gte_v2": 1}}
	err := validateQuery("filter", filter)
	if err == nil || !strings.Contains(err.Error(), "未知的查询操作符") {
		t.Fatalf("未知查询操作符应报错，实际：%v", err)
	}
}

func TestValidateQueryRejectsScriptOperator(t *testing.T) {
	filter := map[string]any{"$where": "this.status === 1"}
	err := validateQuery("filter", filter)
	if err == nil || !strings.Contains(err.Error(), "不允许") {
		t.Fatalf("$where 应被拒绝，实际：%v", err)
	}
}

func TestValidateQueryHintsExtendedJSON(t *testing.T) {
	filter := map[string]any{"_id": map[string]any{"$oid": "65f0"}}
	err := validateQuery("filter", filter)
	if err == nil || !strings.Contains(err.Error(), "扩展 JSON") {
		t.Fatalf("$oid 应提示不支持扩展 JSON，实际：%v", err)
	}
}

func TestValidateQueryHintsExpressionNeedsExpr(t *testing.T) {
	filter := map[string]any{
		"disconnected_at": map[string]any{
			"$gte": map[string]any{
				"$dateSubtract": map[string]any{"startDate": "$$NOW", "unit": "day", "amount": 7},
			},
		},
	}
	err := validateQuery("filter", filter)
	if err == nil || !strings.Contains(err.Error(), "$expr") {
		t.Fatalf("聚合表达式写在查询条件里应提示使用 $expr，实际：%v", err)
	}
}

func TestPreparePipelineRejectsTypoVariable(t *testing.T) {
	_, err := preparePipeline([]map[string]any{
		{"$match": bson.M{}},
		{"$addFields": map[string]any{"now": "$$now"}},
	})
	if err == nil || !strings.Contains(err.Error(), "$$NOW") {
		t.Fatalf("小写的 $$now 应提示 $$NOW，实际：%v", err)
	}
}
