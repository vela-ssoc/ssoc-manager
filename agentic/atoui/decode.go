package atoui

import (
	"encoding/json"
	"errors"

	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uischema"
	"github.com/tmc/a2ui/a2uistream"
)

// decode 把模型给出的 A2UI JSON 变成可投递的消息。
//
// 先严格解析，失败才做容错修复。a2uistream.FixPayload 会全局替换智能引号，
// 连字符串内部的中文引号也会被换掉，一份合法 JSON（"text":"“离线”探针"）
// 会被它改成非法 JSON，所以修复只能是兜底。
//
// 这里只解析，不做组件校验：校验要按 surface 的 catalogId 选校验器，放到 push 里。
func (jtc *JSONToClient) decode(raw string) ([]a2ui.AgentMessage, error) {
	valid := jtc.validator(jtc.catalogs.Default())
	msgs, err := valid.ParseMessages([]byte(raw))
	if err != nil {
		if msgs, err = repair(valid, raw); err != nil {
			return nil, err
		}
	}
	if len(msgs) == 0 {
		return nil, errors.New("a2ui_json 中没有消息")
	}
	jtc.normalize(msgs)

	return msgs, nil
}

// repair 处理模型常见的格式问题：markdown 代码块、尾逗号、单个对象而不是数组。
func repair(valid *a2uischema.Validator, raw string) ([]a2ui.AgentMessage, error) {
	objects, err := a2uistream.FixPayload(raw)
	if err != nil {
		return nil, err
	}
	if len(objects) == 0 {
		return nil, errors.New("a2ui_json 中没有消息")
	}
	data, err := json.Marshal(objects)
	if err != nil {
		return nil, err
	}

	return valid.ParseMessages(data)
}

// normalize 只补默认值，显式 catalogId 需要留给投递时校验，不能把扩展组件改绑到 Basic。
func (jtc *JSONToClient) normalize(msgs []a2ui.AgentMessage) {
	id := jtc.catalogs.Default()
	for i := range msgs {
		if msgs[i].Version == "" || msgs[i].Version == "1.0" {
			msgs[i].Version = a2ui.Version
		}
		if c := msgs[i].CreateSurface; c != nil && c.CatalogID == "" {
			c.CatalogID = id
		}
	}
}
