package agtool

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type MongoSortField struct {
	Field     string `json:"field" jsonschema:"required" jsonschema_description:"排序字段名"`
	Direction int    `json:"direction" jsonschema:"required,enum=1,enum=-1" jsonschema_description:"1 表示升序，-1 表示降序"`
}

type MongoSort []MongoSortField

func (s *MongoSort) UnmarshalJSON(data []byte) error {
	data = bytes.TrimSpace(data)
	var fields []MongoSortField
	if len(data) > 0 && data[0] == '{' {
		// 兼容旧对象格式，按键在原始 JSON 中出现的顺序解码。
		dec := json.NewDecoder(bytes.NewReader(data))
		if _, err := dec.Token(); err != nil {
			return err
		}
		for dec.More() {
			key, err := dec.Token()
			if err != nil {
				return err
			}
			field := MongoSortField{Field: key.(string)}
			if err := dec.Decode(&field.Direction); err != nil {
				return err
			}
			fields = append(fields, field)
		}
		if _, err := dec.Token(); err != nil {
			return err
		}
	} else if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	*s = fields
	return nil
}

func (s MongoSort) document() (bson.D, error) {
	doc := make(bson.D, 0, len(s))
	seen := make(map[string]struct{}, len(s))
	for _, field := range s {
		field.Field = strings.TrimSpace(field.Field)
		if field.Field == "" {
			return nil, fmt.Errorf("sort 字段名不能为空")
		}
		if _, ok := seen[field.Field]; ok {
			return nil, fmt.Errorf("sort 字段 %q 重复", field.Field)
		}
		if field.Direction != 1 && field.Direction != -1 {
			return nil, fmt.Errorf("sort 字段 %q 的 direction 必须为 1 或 -1", field.Field)
		}
		seen[field.Field] = struct{}{}
		doc = append(doc, bson.E{Key: field.Field, Value: field.Direction})
	}
	return doc, nil
}
