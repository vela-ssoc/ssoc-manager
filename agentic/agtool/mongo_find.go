package agtool

import (
	"context"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type FindInput struct {
	Collection string         `json:"collection"          validate:"required"        jsonschema:"required" jsonschema_description:"集合名，必须在允许访问的集合列表中"`
	Filter     map[string]any `json:"filter,omitempty"                                 jsonschema_description:"MongoDB 查询条件，例如 {\"status\":1}"`
	Projection map[string]any `json:"projection,omitempty"                             jsonschema_description:"返回字段投影，例如 {\"hostname\":1,\"status\":1}"`
	Sort       MongoSort      `json:"sort,omitempty"                                   jsonschema_description:"按优先级排列的排序字段，例如 [{\"field\":\"heartbeat_at\",\"direction\":-1},{\"field\":\"_id\",\"direction\":1}]"`
	Limit      int64          `json:"limit"                validate:"required,min=1,max=200" jsonschema:"required" jsonschema_description:"返回条数，范围 1~200"`
	Skip       int64          `json:"skip,omitempty"       validate:"omitempty,min=0,max=10000" jsonschema_description:"跳过条数，最大 10000"`
}

type FindOutput struct {
	Collection string   `json:"collection"`
	Count      int64    `json:"count"`
	Documents  []bson.M `json:"documents,omitempty"`
	Error      string   `json:"error,omitempty"`
}

// SetToolError 把可修正的错误交给模型，避免整轮运行被中断。
func (o *FindOutput) SetToolError(message string) { o.Error = message }

func (mgo *Mongo) find(ctx context.Context, in FindInput) (*FindOutput, error) {
	coll, err := mgo.collection(in.Collection)
	if err != nil {
		return &FindOutput{Collection: in.Collection, Error: err.Error()}, nil
	}
	if err = validateQuery("filter", in.Filter); err != nil {
		return &FindOutput{Collection: in.Collection, Error: err.Error()}, nil
	}
	sort, err := in.Sort.document()
	if err != nil {
		return &FindOutput{Collection: in.Collection, Error: err.Error()}, nil
	}

	opts := options.Find().
		SetLimit(in.Limit).
		SetSkip(in.Skip).
		SetAllowDiskUse(true)
	if len(sort) > 0 {
		opts.SetSort(sort)
	}
	if len(in.Projection) > 0 {
		opts.SetProjection(in.Projection)
	}

	ctx, cancel := context.WithTimeout(ctx, mgo.timeout)
	defer cancel()
	cursor, err := coll.Find(ctx, in.Filter, opts)
	if err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &FindOutput{Collection: in.Collection, Error: message}, nil
		}
		return nil, err
	}
	var docs []bson.M
	if err = cursor.All(ctx, &docs); err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &FindOutput{Collection: in.Collection, Error: message}, nil
		}
		return nil, err
	}

	return &FindOutput{
		Collection: in.Collection,
		Count:      int64(len(docs)),
		Documents:  docs,
	}, nil
}
