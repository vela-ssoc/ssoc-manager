package agtool

import (
	"context"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type AggregateInput struct {
	Collection string           `json:"collection" validate:"required"       jsonschema:"required" jsonschema_description:"集合名，必须在允许访问的集合列表中"`
	Pipeline   []map[string]any `json:"pipeline"   validate:"required,min=1" jsonschema:"required" jsonschema_description:"聚合管道数组，使用标准 MongoDB 聚合语法；系统会自动补 $limit 200"`
}

type AggregateOutput struct {
	Collection string   `json:"collection"`
	Count      int      `json:"count"`
	Documents  []bson.M `json:"documents,omitempty"`
	Error      string   `json:"error,omitempty"`
}

// SetToolError 把可修正的错误交给模型，避免整轮运行被中断。
func (o *AggregateOutput) SetToolError(message string) { o.Error = message }

func (mgo *Mongo) aggregate(ctx context.Context, in AggregateInput) (*AggregateOutput, error) {
	coll, err := mgo.collection(in.Collection)
	if err != nil {
		return &AggregateOutput{Collection: in.Collection, Error: err.Error()}, nil
	}

	pipeline, err := preparePipeline(in.Pipeline)
	if err != nil {
		return &AggregateOutput{Collection: in.Collection, Error: err.Error()}, nil
	}

	ctx, cancel := context.WithTimeout(ctx, mgo.timeout)
	defer cancel()
	cursor, err := coll.Aggregate(ctx, pipeline, options.Aggregate().SetAllowDiskUse(true))
	if err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &AggregateOutput{Collection: in.Collection, Error: message}, nil
		}
		return nil, err
	}
	var docs []bson.M
	if err = cursor.All(ctx, &docs); err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &AggregateOutput{Collection: in.Collection, Error: message}, nil
		}
		return nil, err
	}

	return &AggregateOutput{
		Collection: in.Collection,
		Count:      len(docs),
		Documents:  docs,
	}, nil
}
