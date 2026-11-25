package einox

import (
	"context"
	"errors"
	"io"
	"log/slog"

	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/schema"
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
)

type AGUIEmit struct {
	sse *eventsource.Writer
	log *slog.Logger
}

func NewAGUIEmit(sse *eventsource.Writer, log *slog.Logger) *AGUIEmit {
	return &AGUIEmit{sse: sse, log: log}
}

func (ae *AGUIEmit) Emit(_ context.Context, evt events.Event) error {
	return ae.sse.JSON("", evt)
}

func (ae *AGUIEmit) Error(ctx context.Context, err error) error {
	return ae.Failed(ctx, err.Error())
}

// Failed 只发 RUN_ERROR。
//
// 文本消息的关闭由 Run 负责：只有真正打开过的 messageId 才能发 TEXT_MESSAGE_END，
// 否则会违反 AG-UI "不得对未打开标识符发 content/end" 的约束。
func (ae *AGUIEmit) Failed(ctx context.Context, failedMsg string) error {
	return ae.Emit(ctx, events.NewRunErrorEvent(failedMsg))
}

func (ae *AGUIEmit) newReasoningEmit() *ReasoningEmit {
	return &ReasoningEmit{
		emit:  ae,
		msgID: events.GenerateMessageID(),
	}
}

// Run 消费一次 agent 运行的事件流，并把它翻译成 AG-UI 事件。
//
// 一次 Next() 是一个 agent 步骤的输出：assistant = 一次模型调用（流式内容在
// MessageStream 里，token 不会单独变成事件），tool = 一次工具执行结果。
// 方法内部负责 RUN_STARTED / RUN_FINISHED 以及文本消息的生命周期。
func (ae *AGUIEmit) Run(ctx context.Context, sess Session, run *adk.AsyncIterator[*adk.TypedAgentEvent[*schema.Message]]) error {
	threadID, runID := sess.ThreadID, sess.RunID
	if err := ae.Emit(ctx, events.NewRunStartedEvent(threadID, runID)); err != nil {
		ae.log.Error("消息 RUN_STARTED_EVENT 发送出错", "err", err)

		return err
	}

	// 懒打开：第一段正文到达时才发 TEXT_MESSAGE_START。
	// 只调工具、没有正文的 run 因此不会留下一条空的 assistant 消息。
	text := ae.newTextMessageEmit(sess)

	for {
		event, ok := run.Next()
		if !ok {
			break
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if event.Err != nil {
			ae.log.Error("AI 运行失败", "err", event.Err)
			_ = text.Close(ctx)
			_ = ae.Error(ctx, event.Err)

			return nil
		}
		if event.Output == nil || event.Output.MessageOutput == nil {
			continue
		}
		if err := ae.emitMessage(ctx, text, event.Output.MessageOutput); err != nil {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			ae.log.Error("AI 输出事件处理失败", "err", err)
			_ = text.Close(ctx)
			_ = ae.Error(ctx, err)

			return nil
		}
	}
	if err := text.Close(ctx); err != nil {
		return err
	}

	return ae.Emit(ctx, events.NewRunFinishedEvent(threadID, runID))
}

// emitMessage 把一次 agent 步骤的输出翻译成 AG-UI 事件。
func (ae *AGUIEmit) emitMessage(ctx context.Context, text *TextMessageEmit, out *adk.TypedMessageVariant[*schema.Message]) error {
	switch out.Role {
	case schema.Assistant:
		return ae.emitAssistant(ctx, text, out)
	default:
		if out.MessageStream != nil {
			out.MessageStream.Close()
		}

		return nil
	}
}

// emitAssistant 处理一次模型调用的输出：推理内容走 REASONING_*，正文走
// TEXT_MESSAGE_CONTENT。工具调用及其结果仅在 Agent 内部使用。
func (ae *AGUIEmit) emitAssistant(ctx context.Context, text *TextMessageEmit, out *adk.TypedMessageVariant[*schema.Message]) error {
	reason := ae.newReasoningEmit()

	if out.IsStreaming {
		if out.MessageStream == nil {
			return nil
		}
		defer out.MessageStream.Close()

		for {
			chunk, err := out.MessageStream.Recv()
			if errors.Is(err, io.EOF) {
				break
			}
			if err != nil {
				return err
			}
			if chunk == nil {
				continue
			}
			if err = reason.Delta(ctx, chunk.ReasoningContent); err != nil {
				return err
			}
			if chunk.Content == "" {
				continue
			}
			if err = reason.Close(ctx); err != nil {
				return err
			}
			if err = text.Delta(ctx, chunk.Content); err != nil {
				return err
			}
		}
		return reason.Close(ctx)
	}

	if out.Message == nil {
		return reason.Close(ctx)
	}
	if err := reason.Delta(ctx, out.Message.ReasoningContent); err != nil {
		return err
	}
	if err := reason.Close(ctx); err != nil {
		return err
	}
	return text.Delta(ctx, out.Message.Content)
}

// NewTextMessageEmit 为本条 run 创建文本消息发送器，使用会话的 messageId。
func (ae *AGUIEmit) newTextMessageEmit(sess Session) *TextMessageEmit {
	return &TextMessageEmit{emit: ae, msgID: sess.MessageID}
}

type ReasoningEmit struct {
	emit    *AGUIEmit
	msgID   string
	started bool
	closed  bool
}

func (re *ReasoningEmit) Delta(ctx context.Context, delta string) error {
	if delta == "" || re.closed {
		return nil
	}
	if !re.started {
		re.started = true
		if err := re.emit.Emit(ctx, events.NewReasoningStartEvent(re.msgID)); err != nil {
			return err
		}
		if err := re.emit.Emit(ctx, events.NewReasoningMessageStartEvent(re.msgID, string(schema.Assistant))); err != nil {
			return err
		}
	}

	return re.emit.Emit(ctx, events.NewReasoningMessageContentEvent(re.msgID, delta))
}

func (re *ReasoningEmit) Close(ctx context.Context) error {
	if !re.started || re.closed {
		return nil
	}
	re.closed = true
	if err := re.emit.Emit(ctx, events.NewReasoningMessageEndEvent(re.msgID)); err != nil {
		return err
	}

	return re.emit.Emit(ctx, events.NewReasoningEndEvent(re.msgID))
}

// TextMessageEmit 是懒打开的文本消息。
//
// 规范只要求 open → content* → close 且不得对未打开的标识符发事件，
// 并不要求在一开始就打开。按需打开可以避免"只调工具、没有正文"的 run
// 留下一条空的 assistant 消息，也让工具调用落在文本消息之外。
type TextMessageEmit struct {
	emit    *AGUIEmit
	msgID   string
	started bool
	closed  bool
}

// Delta 追加一段正文；第一段到达时才补发 TEXT_MESSAGE_START。
func (te *TextMessageEmit) Delta(ctx context.Context, delta string) error {
	if delta == "" || te.closed {
		return nil
	}
	if !te.started {
		te.started = true
		if err := te.emit.Emit(ctx, events.NewTextMessageStartEvent(te.msgID)); err != nil {
			return err
		}
	}

	return te.emit.Emit(ctx, events.NewTextMessageContentEvent(te.msgID, delta))
}

// Close 关闭文本消息；从未打开过就什么都不发。
func (te *TextMessageEmit) Close(ctx context.Context) error {
	if !te.started || te.closed {
		return nil
	}
	te.closed = true

	return te.emit.Emit(ctx, events.NewTextMessageEndEvent(te.msgID))
}
