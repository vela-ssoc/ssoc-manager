package agtool

import "context"

type DistinctInput struct {
	Collection string         `json:"collection"          validate:"required" jsonschema:"required" jsonschema_description:"集合名，必须在允许访问的集合列表中"`
	Field      string         `json:"field"               validate:"required" jsonschema:"required" jsonschema_description:"要去重的字段名，支持点号路径，例如 broker.slug"`
	Filter     map[string]any `json:"filter,omitempty"                          jsonschema_description:"先过滤再取去重值，例如 {\"status\":1}"`
}

type DistinctOutput struct {
	Collection string `json:"collection"`
	Field      string `json:"field"`
	Count      int    `json:"count"`
	Values     []any  `json:"values,omitempty"`
	Error      string `json:"error,omitempty"`
}

// SetToolError 把可修正的错误交给模型，避免整轮运行被中断。
func (o *DistinctOutput) SetToolError(message string) { o.Error = message }

func (mgo *Mongo) distinct(ctx context.Context, in DistinctInput) (*DistinctOutput, error) {
	coll, err := mgo.collection(in.Collection)
	if err != nil {
		return &DistinctOutput{Collection: in.Collection, Field: in.Field, Error: err.Error()}, nil
	}
	if err = validateQuery("filter", in.Filter); err != nil {
		return &DistinctOutput{Collection: in.Collection, Field: in.Field, Error: err.Error()}, nil
	}

	ctx, cancel := context.WithTimeout(ctx, mgo.timeout)
	defer cancel()
	result := coll.Distinct(ctx, in.Field, in.Filter)
	if err := result.Err(); err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &DistinctOutput{Collection: in.Collection, Field: in.Field, Error: message}, nil
		}
		return nil, err
	}

	var values []any
	if err := result.Decode(&values); err != nil {
		if message, ok := recoverable(err, mgo.timeout); ok {
			return &DistinctOutput{Collection: in.Collection, Field: in.Field, Error: message}, nil
		}
		return nil, err
	}

	return &DistinctOutput{
		Collection: in.Collection,
		Field:      in.Field,
		Count:      len(values),
		Values:     values,
	}, nil
}
