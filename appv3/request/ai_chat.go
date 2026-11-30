package request

import (
	"slices"
	"strings"

	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/types"
	"github.com/cloudwego/eino/schema"
)

type AIChatRunAgentInput struct {
	Model          string              `json:"model"    validate:"required"`
	ThreadID       string              `json:"threadId" validate:"required"`
	RunID          string              `json:"runId"    validate:"required"`
	Messages       []types.Message     `json:"messages" validate:"required,gte=1"`
	ParentRunID    *string             `json:"parentRunId,omitempty"`
	State          any                 `json:"state"`
	Tools          []types.Tool        `json:"tools"`
	Context        []types.Context     `json:"context"`
	ForwardedProps any                 `json:"forwardedProps"`
	Resume         []types.ResumeEntry `json:"resume,omitempty"`
}

// UserQuery 返回本次请求最后一条用户消息的文本，用于组件选择等需求侧判断。
func (a AIChatRunAgentInput) UserQuery() string {
	for _, v := range slices.Backward(a.Messages) {
		if v.Role == types.RoleUser {
			return a.parseContent(v.Content)
		}
	}

	return ""
}

func (a AIChatRunAgentInput) AgenticMessages() []*schema.AgenticMessage {
	msgs := make([]*schema.AgenticMessage, 0, len(a.Messages))

	// 记录 ToolCallID 对应的工具名称。
	toolNames := make(map[string]string)

	for _, msg := range a.Messages {
		switch msg.Role {
		case types.RoleSystem, types.RoleDeveloper:
			txt := a.parseContent(msg.Content)
			if txt != "" {
				msgs = append(msgs, schema.SystemAgenticMessage(txt))
			}

		case types.RoleUser:
			txt := a.parseContent(msg.Content)
			msgs = append(msgs, schema.UserAgenticMessage(txt))

		case types.RoleAssistant:
			agenticMsg := &schema.AgenticMessage{
				Role: schema.AgenticRoleTypeAssistant,
			}

			// 普通文本。
			txt := a.parseContent(msg.Content)
			if txt != "" {
				agenticMsg.ContentBlocks = append(
					agenticMsg.ContentBlocks,
					schema.NewContentBlock(&schema.AssistantGenText{
						Text: txt,
					}),
				)
			}

			// Function Tool Calls。
			for _, tc := range msg.ToolCalls {
				toolNames[tc.ID] = tc.Function.Name

				agenticMsg.ContentBlocks = append(
					agenticMsg.ContentBlocks,
					schema.NewContentBlock(&schema.FunctionToolCall{
						CallID:    tc.ID,
						Name:      tc.Function.Name,
						Arguments: tc.Function.Arguments,
					}),
				)
			}

			if len(agenticMsg.ContentBlocks) > 0 {
				msgs = append(msgs, agenticMsg)
			}

		case types.RoleTool:
			name := msg.Name
			if name == "" {
				name = toolNames[msg.ToolCallID]
			}

			content := a.parseContent(msg.Content)

			// 保留工具执行错误信息。
			if msg.Error != "" {
				content += "\nTool Error: " + msg.Error
			}

			agenticMsg := &schema.AgenticMessage{
				Role: schema.AgenticRoleTypeAssistant,
				ContentBlocks: []*schema.ContentBlock{
					schema.NewContentBlock(&schema.FunctionToolResult{
						CallID: msg.ToolCallID,
						Name:   name,
						Content: []*schema.FunctionToolResultContentBlock{
							{
								Type: schema.FunctionToolResultContentBlockTypeText,
								Text: &schema.UserInputText{
									Text: content,
								},
							},
						},
					}),
				},
			}

			msgs = append(msgs, agenticMsg)
		}
	}

	return msgs
}

func (a AIChatRunAgentInput) parseContent(v any) string {
	switch ct := v.(type) {
	case string:
		return ct
	case []any: // types.InputContent
		return a.readInputContent(ct)
	default:
		return ""
	}
}

func (a AIChatRunAgentInput) readInputContent(cts []any) string {
	buf := new(strings.Builder)
	for _, ct := range cts {
		parts, ok := ct.(map[string]any)
		if !ok || parts["type"] != "text" {
			continue
		}
		if msg, _ := parts["text"].(string); msg != "" {
			buf.WriteString(msg)
		}
	}

	return buf.String()
}
