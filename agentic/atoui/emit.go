package atoui

import (
	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/tmc/a2ui"
)

const (
	// activityType 是 AG-UI 里承载 A2UI surface 的活动类型。
	activityType = "a2ui-surface"
	// messagePrefix 让每张 surface 在 AG-UI 里拥有稳定且唯一的活动 messageId。
	messagePrefix = "a2ui-surface-"
)

// surfaceMessageID 返回 surface 对应的 AG-UI 活动 ID。
//
// 一个 surface 一个 ID，且在整个 surface 生命周期内不变：
// 客户端靠它把 delta patch 应用到正确的 content 文档上。
func surfaceMessageID(surfaceID string) string { return messagePrefix + surfaceID }

// snapshotEvent 用完整操作序列覆盖一张 surface。
//
// 客户端收到同一 messageId 的 snapshot 时整体替换 content，
// 因此它既是"创建"，也是"重建"，还是新 run 的第一条事件。
func snapshotEvent(surfaceID string, ops []a2ui.AgentMessage) events.Event {
	content := map[string]any{"a2ui_operations": ops}

	return events.NewActivitySnapshotEvent(surfaceMessageID(surfaceID), activityType, content)
}

// deltaEvent 在已有基线上追加操作。
func deltaEvent(surfaceID string, ops []a2ui.AgentMessage) events.Event {
	patch := make([]events.JSONPatchOperation, 0, len(ops))
	for _, op := range ops {
		patch = append(patch, events.JSONPatchOperation{
			Op:    "add",
			Path:  "/a2ui_operations/-",
			Value: op,
		})
	}

	return events.NewActivityDeltaEvent(surfaceMessageID(surfaceID), activityType, patch)
}

// deleteMessage 构造删除 surface 的 A2UI 消息。
func deleteMessage(surfaceID string) a2ui.AgentMessage {
	return a2ui.AgentMessage{
		Version:       a2ui.Version,
		DeleteSurface: &a2ui.DeleteSurface{SurfaceID: surfaceID},
	}
}
