package einox

import (
	"context"
	"io"

	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/types"
	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/schema"
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
)

type AGUIEmit struct {
	sse   *eventsource.Writer
	msgID string
	assis *assistantEmit
}

func NewAGUIEmit(sse *eventsource.Writer, msgID string) *AGUIEmit {
	emit := &AGUIEmit{sse: sse, msgID: msgID}
	emit.assis = emit.newAssistantEmit()

	return emit
}

func (e *AGUIEmit) Emit(_ context.Context, evt events.Event) error {
	return e.sse.JSON("", evt)
}

func (e *AGUIEmit) Error(ctx context.Context, err error) error {
	return e.Failed(ctx, err.Error())
}

// Failed 只发 RUN_ERROR。
//
// 文本消息的关闭由 Run 负责：只有真正打开过的 messageId 才能发 TEXT_MESSAGE_END，
// 否则会违反 AG-UI "不得对未打开标识符发 content/end" 的约束。
func (e *AGUIEmit) Failed(ctx context.Context, msg string) error {
	return e.Emit(ctx, events.NewRunErrorEvent(msg))
}

func (e *AGUIEmit) Consume(ctx context.Context, async *adk.AsyncIterator[*adk.TypedAgentEvent[*schema.AgenticMessage]]) (*schema.TokenUsage, error) {
	defer e.assis.Close(ctx)

	var err error
	usage := new(schema.TokenUsage)
	for {
		evt, ok := async.Next()
		if !ok {
			break
		}

		if err = e.readEvent(ctx, evt, usage); err != nil {
			break
		}
	}

	return usage, err
}

func (e *AGUIEmit) readEvent(ctx context.Context, evt *adk.TypedAgentEvent[*schema.AgenticMessage], usage *schema.TokenUsage) error {
	if evt == nil {
		return nil
	}
	if evt.Err != nil {
		return evt.Err
	}
	if evt.Output == nil || evt.Output.MessageOutput == nil {
		return nil
	}

	return e.readMessageVariant(ctx, evt.Output.MessageOutput, usage)
}

func (e *AGUIEmit) readMessageVariant(ctx context.Context, msg *adk.TypedMessageVariant[*schema.AgenticMessage], usage *schema.TokenUsage) error {
	if msg.IsStreaming {
		return e.readStreamMessage(ctx, msg.MessageStream, usage)
	}
	reason := e.newReasoningEmit()
	defer reason.Close(ctx)

	return e.readMessage(ctx, msg.Message, reason, usage)
}

func (e *AGUIEmit) readStreamMessage(ctx context.Context, stm *schema.StreamReader[*schema.AgenticMessage], usage *schema.TokenUsage) error {
	if stm == nil {
		return nil
	}
	defer stm.Close()

	reason := e.newReasoningEmit()
	defer reason.Close(ctx)

	for {
		if err := ctx.Err(); err != nil {
			return err
		}

		msg, err := stm.Recv()
		if err == io.EOF {
			break
		}
		if err != nil {
			return err
		}

		if err = e.readMessage(ctx, msg, reason, usage); err != nil {
			return err
		}
	}

	return nil
}

func (e *AGUIEmit) readMessage(ctx context.Context, msg *schema.AgenticMessage, reason *reasoningEmit, usage *schema.TokenUsage) error {
	if msg == nil {
		return nil
	}

	// msg.ResponseMeta.TokenUsage
	if meta := msg.ResponseMeta; meta != nil {
		e.addTokenUsage(usage, meta.TokenUsage)
	}

	var err error
	for _, block := range msg.ContentBlocks {
		if block == nil {
			continue
		}

		switch block.Type {
		case schema.ContentBlockTypeReasoning:
			if block.Reasoning != nil {
				err = reason.Emit(ctx, block.Reasoning)
			}
		case schema.ContentBlockTypeAssistantGenText:
			if block.AssistantGenText != nil {
				err = e.assis.Emit(ctx, block.AssistantGenText)
			}
		}
		if err != nil {
			break
		}
	}

	return err
}

func (e *AGUIEmit) addTokenUsage(dst, cur *schema.TokenUsage) {
	if cur == nil {
		return
	}

	dst.PromptTokens += cur.PromptTokens
	dst.PromptTokenDetails.CachedTokens += cur.PromptTokenDetails.CachedTokens
	dst.PromptTokenDetails.CacheWriteTokens += cur.PromptTokenDetails.CacheWriteTokens
	dst.CompletionTokens += cur.CompletionTokens
	dst.TotalTokens += cur.TotalTokens
	dst.CompletionTokensDetails.ReasoningTokens += cur.CompletionTokensDetails.ReasoningTokens
}

func (e *AGUIEmit) newReasoningEmit() *reasoningEmit {
	return &reasoningEmit{id: events.GenerateMessageID(), emit: e}
}

func (e *AGUIEmit) newAssistantEmit() *assistantEmit {
	return &assistantEmit{id: e.msgID, emit: e}
}

type reasoningEmit struct {
	id      string
	emit    *AGUIEmit
	started bool
	closed  bool
}

func (e *reasoningEmit) Emit(ctx context.Context, reason *schema.Reasoning) error {
	if e.closed || reason == nil || reason.Text == "" {
		return nil
	}

	if !e.started {
		event := events.NewReasoningMessageStartEvent(e.id, string(types.RoleReasoning))
		if err := e.emit.Emit(ctx, event); err != nil {
			return err
		}
		e.started = true
	}

	return e.emit.Emit(ctx, events.NewReasoningMessageContentEvent(e.id, reason.Text))
}

func (e *reasoningEmit) Close(ctx context.Context) error {
	if e.closed || !e.started {
		return nil
	}
	e.closed = true

	return e.emit.Emit(ctx, events.NewReasoningMessageEndEvent(e.id))
}

type assistantEmit struct {
	id      string
	emit    *AGUIEmit
	started bool
	closed  bool
}

func (e *assistantEmit) Emit(ctx context.Context, msg *schema.AssistantGenText) error {
	if e.closed || msg == nil || msg.Text == "" {
		return nil
	}

	if !e.started {
		event := events.NewTextMessageStartEvent(e.id, events.WithRole(string(types.RoleAssistant)))
		if err := e.emit.Emit(ctx, event); err != nil {
			return err
		}
		e.started = true
	}

	return e.emit.Emit(ctx, events.NewTextMessageContentEvent(e.id, msg.Text))
}

func (e *assistantEmit) Close(ctx context.Context) error {
	if e.closed || !e.started {
		return nil
	}
	e.closed = true

	return e.emit.Emit(ctx, events.NewTextMessageEndEvent(e.id))
}
