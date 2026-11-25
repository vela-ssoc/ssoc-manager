package atoui

import "github.com/tmc/a2ui"

// surfaceGroup 是一个 tool call 里针对同一张 surface 的操作序列。
type surfaceGroup struct {
	id   string
	msgs []a2ui.AgentMessage
}

// groupBySurface 按 surfaceId 分组，并保持首次出现的顺序。
//
// 一次 tool call 可能同时动多张 surface，而 AG-UI 一个事件只对应一个 messageId，
// 所以必须先分组再投递。
func groupBySurface(msgs []a2ui.AgentMessage) []surfaceGroup {
	index := make(map[string]int, len(msgs))
	groups := make([]surfaceGroup, 0, len(msgs))
	for _, msg := range msgs {
		id := messageSurfaceID(msg)
		pos, exists := index[id]
		if !exists {
			index[id] = len(groups)
			groups = append(groups, surfaceGroup{id: id, msgs: []a2ui.AgentMessage{msg}})
			continue
		}
		groups[pos].msgs = append(groups[pos].msgs, msg)
	}

	return groups
}

// batchState 返回一批操作执行完之后 surface 的状态。
//
// delete 之后再 create（整体替换的写法）会被认成"创建"。
func batchState(msgs []a2ui.AgentMessage) (created, deleted bool) {
	for _, msg := range msgs {
		switch {
		case msg.CreateSurface != nil:
			created, deleted = true, false
		case msg.DeleteSurface != nil:
			created, deleted = false, true
		}
	}

	return created, deleted
}

// messageSurfaceID 返回消息指向的 surface。协议要求每条消息都带 surfaceId。
func messageSurfaceID(msg a2ui.AgentMessage) string {
	switch {
	case msg.CreateSurface != nil:
		return msg.CreateSurface.SurfaceID
	case msg.UpdateComponents != nil:
		return msg.UpdateComponents.SurfaceID
	case msg.UpdateDataModel != nil:
		return msg.UpdateDataModel.SurfaceID
	case msg.DeleteSurface != nil:
		return msg.DeleteSurface.SurfaceID
	default:
		return ""
	}
}

func cloneOps(ops []a2ui.AgentMessage) []a2ui.AgentMessage {
	if len(ops) == 0 {
		return nil
	}

	return append([]a2ui.AgentMessage(nil), ops...)
}
