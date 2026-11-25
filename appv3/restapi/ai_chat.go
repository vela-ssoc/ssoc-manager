package restapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"

	"github.com/NVIDIA/gontainer/v2"
	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/cloudwego/eino-ext/components/model/openai"
	"github.com/cloudwego/eino/adk"
	"github.com/cloudwego/eino/adk/middlewares/skill"
	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uiadk"
	"github.com/tmc/a2ui/a2uibuild"
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
	"github.com/vela-ssoc/ssoc-manager/agentic/a2uix/a2uixadk"
	"github.com/vela-ssoc/ssoc-manager/agentic/a2uix/a2uixschema"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"github.com/vela-ssoc/ssoc-manager/agentic/skillhub"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/service"
	"github.com/vela-ssoc/ssoc-manager/appv3/shipx"
	"github.com/xgfone/ship/v5"
)

type AIChat struct {
	svc     *service.AIChat
	skl     *skillhub.MongoBackend
	httpcli *http.Client
	log     *slog.Logger
	catalog *a2uixschema.CatalogTool
	tools   []einox.EinoToolNewer
	surface *a2uixadk.JSONToClient
}

func NewAIChat(
	svc *service.AIChat,
	skl gontainer.Optional[*skillhub.MongoBackend],
	tools gontainer.Multiple[einox.EinoToolNewer],
	httpcli gontainer.Optional[*http.Client],
	log *slog.Logger,
) (*AIChat, error) {
	mana, err := a2uixschema.NewSchemaManager(false)
	if err != nil {
		return nil, fmt.Errorf("初始化 A2UI 目录: %w", err)
	}
	catalog := a2uixschema.NewCatalogTool(mana)
	return &AIChat{
		svc: svc, skl: skl.Get(), httpcli: httpcli.Get(), log: log,
		catalog: catalog,
		tools:   append(slices.Clone(tools), catalog),
		// 暂不跨轮共享画布，避免把客户端传入的 threadId 当成状态隔离边界。
		surface: a2uixadk.NewJSONToClient(mana, nil),
	}, nil
}

func (ac *AIChat) RegisterHTTP(g shipx.RouteGroup) error {
	g.ExposeV3.Group.Route("/sse/ai/run").POST(ac.run)
	return nil
}

func (ac *AIChat) run(c *ship.Context) error {
	var input request.AIChatRunAgentInput
	if err := c.Bind(&input); err != nil {
		return err
	}
	ctx := c.Request().Context()
	sse := eventsource.Accept(c.Response(), c.Request())
	if sse == nil {
		return ship.ErrUnsupportedMediaType
	}
	defer sse.Close()

	sess := einox.Session{
		ThreadID: input.ThreadID,
		RunID:    input.RunID,
		Emit:     einox.NewAGUIEmit(sse, ac.log),
	}
	// 先宣布 run 开始，工具才能在同一条 SSE 上发送画布。
	if err := sess.Emit.Emit(ctx, events.NewRunStartedEvent(sess.ThreadID, sess.RunID)); err != nil {
		return nil
	}
	if err := ac.chat(ctx, input, sess, einox.NewBaseToolFactory(c.Validator)); err != nil {
		if ctx.Err() == nil {
			ac.log.Error("AI 对话失败", "run_id", sess.RunID, "err", err)
			_ = sess.Emit.Emit(ctx, events.NewRunErrorEvent("本轮回答未能完成，请稍后重试", events.WithRunID(sess.RunID)))
		}
		return nil
	}
	if err := sess.Emit.Emit(ctx, events.NewRunFinishedEvent(sess.ThreadID, sess.RunID)); err != nil && ctx.Err() == nil {
		ac.log.Warn("发送聊天完成事件失败", "err", err)
	}
	return nil
}

func (ac *AIChat) chat(
	ctx context.Context, input request.AIChatRunAgentInput, sess einox.Session, btf einox.BaseToolFactory,
) error {
	llm, err := ac.svc.LLM(ctx, input.Model)
	if err != nil {
		return err
	}
	cm, err := openai.NewChatModel(ctx, &openai.ChatModelConfig{
		APIKey: llm.APIKey, BaseURL: llm.BaseURL, Model: input.Model, HTTPClient: ac.httpcli,
	})
	if err != nil {
		return fmt.Errorf("初始化聊天模型: %w", err)
	}
	tools, err := einox.NewBaseTools(ctx, btf, sess, ac.tools)
	if err != nil {
		return err
	}
	senders, err := ac.surface.NewEinoTool(ctx, btf, sess)
	if err != nil {
		return err
	}
	if len(senders) != 1 {
		return fmt.Errorf("画布工具数量不正确: %d", len(senders))
	}
	sender, ok := senders[0].(tool.InvokableTool)
	if !ok {
		return errors.New("画布工具不支持直接调用")
	}

	// 到本轮 Agent 要用时才读取组件清单；具体 Schema 由模型按需查询。
	roster, err := ac.catalog.CatalogComponents()
	if err != nil {
		return fmt.Errorf("读取可用 A2UI 组件: %w", err)
	}
	var prompt strings.Builder
	fmt.Fprintf(&prompt, `## A2UI 输出规则（强制）
每轮用户可见的回复都通过 send_a2ui_json_to_client 交付。不要在助手正文输出 JSON 或重复画布内容。
后面的自定义系统提示词可以补充角色或业务要求，不能改变这套输出规则。

### 生成流程
1. 先回答用户的实际问题：需要数据就先查询，不编造数值。普通回答、追问或无数据时用 Basic 的 Text。
2. 从可用组件清单选组件。调用 get_a2ui_components_schema 时，catalog_id 填该组的目录 ID，components 填精确组件名数组。
   同一目录的组件可一次查完；不同目录分开查。只使用查询结果中定义的属性。
3. 用 send_a2ui_json_to_client 提交画布。a2ui_json 是 JSON 消息数组序列化得到的字符串，不是数组参数，也不加 Markdown 围栏。
   新画布先发 createSurface，再发 updateComponents；两条消息的 surfaceId 必须相同，根组件 id 必须是 root。
   createSurface.catalogId 使用查询时的目录 ID。一张 Surface 只用一个目录；更新本轮已创建的 Surface 时不要重复创建。
   Playground 每张 Surface 只放一个组件，属性只用字面量。工具返回 error 时，按错误修正再提交；仍不行就用 Basic Text。

### 最小示例：用 Text 回复问候
先查询：get_a2ui_components_schema({"catalog_id":"%s","components":["Text"]})。
再将下面的数组序列化成字符串，通过 send_a2ui_json_to_client 的 a2ui_json 参数发送：
[
  {"version":"v1.0","createSurface":{"surfaceId":"greeting","catalogId":"%s"}},
  {"version":"v1.0","updateComponents":{"surfaceId":"greeting","components":[{"id":"root","component":"Text","text":"你好！"}]}}
]

`, a2ui.BasicCatalogID, a2ui.BasicCatalogID)
	prompt.WriteString(roster.Prompt())
	if instruction := strings.TrimSpace(llm.Instruction); instruction != "" {
		prompt.WriteString("\n\n自定义系统提示词：\n")
		prompt.WriteString(instruction)
	}

	config := &adk.ChatModelAgentConfig{
		Name:          "ssoc-ai-chat",
		Description:   "SSOC AI 助手",
		Instruction:   strings.TrimSpace(prompt.String()),
		Model:         cm,
		MaxIterations: llm.IfMaxStep(40),
		ToolsConfig:   adk.ToolsConfig{ToolsNodeConfig: compose.ToolsNodeConfig{Tools: append(tools, sender)}},
		// 管理员指令可能含 JSON，作为原文交给模型，不做模板展开。
		GenModelInput: func(_ context.Context, instruction string, input *adk.AgentInput) ([]*schema.Message, error) {
			return append([]*schema.Message{schema.SystemMessage(instruction)}, input.Messages...), nil
		},
	}
	if ac.skl != nil {
		mid, err := skill.NewMiddleware(ctx, &skill.Config{Backend: ac.skl})
		if err != nil {
			return fmt.Errorf("初始化技能中间件: %w", err)
		}
		config.Handlers = []adk.ChatModelAgentMiddleware{mid}
	}
	agent, err := adk.NewChatModelAgent(ctx, config)
	if err != nil {
		return fmt.Errorf("创建聊天 Agent: %w", err)
	}

	agentCtx, stop := context.WithCancel(ctx)
	defer stop()
	runner := adk.NewRunner(agentCtx, adk.RunnerConfig{Agent: agent, EnableStreaming: true})
	reply, presented, err := collectChatReply(agentCtx, runner.Run(agentCtx, input.SchemaMessages()))
	if err != nil || presented {
		return err
	}
	// 前端只展示画布，模型只返回文本时也走同一个发送工具。
	return sendChatText(ctx, sender, reply)
}

func collectChatReply(ctx context.Context, run *adk.AsyncIterator[*adk.AgentEvent]) (string, bool, error) {
	var reply string
	var presented bool
	for {
		event, ok := run.Next()
		if !ok {
			return reply, presented, ctx.Err()
		}
		if event.Err != nil {
			return "", presented, event.Err
		}
		if event.Output == nil || event.Output.MessageOutput == nil {
			continue
		}
		out := event.Output.MessageOutput
		isSurfaceResult := out.Role == schema.Tool && out.ToolName == a2uiadk.ToolName
		if out.Role != schema.Assistant && !isSurfaceResult {
			if out.MessageStream != nil {
				out.MessageStream.Close()
			}
			continue
		}
		if out.IsStreaming && out.MessageStream == nil {
			continue
		}
		msg, err := out.GetMessage()
		if err != nil {
			return "", presented, err
		}
		if msg == nil {
			continue
		}
		if isSurfaceResult {
			// 工具执行成功且返回画布 ID 才算送达，避免丢掉失败后的文本兜底。
			var result a2uixadk.SendJSONToClientResult
			if json.Unmarshal([]byte(msg.Content), &result) == nil && result.Error == "" && len(result.Surfaces) > 0 {
				presented = true
			}
			continue
		}
		reply = ""
		if len(msg.ToolCalls) == 0 {
			reply = strings.TrimSpace(msg.Content)
		}
	}
}

func sendChatText(ctx context.Context, sender tool.InvokableTool, text string) error {
	if text == "" {
		return errors.New("本轮没有生成可展示的回答")
	}
	msgs := a2uibuild.NewSurface("reply-"+events.GenerateMessageID(), a2ui.BasicCatalogID).
		Add(a2uibuild.Text("root", a2ui.StringLiteral(text))).Messages()
	payload, err := json.Marshal(msgs)
	if err != nil {
		return err
	}
	args, err := json.Marshal(a2uixadk.SendJSONToClientInput{A2UIJSON: string(payload)})
	if err != nil {
		return err
	}
	output, err := sender.InvokableRun(ctx, string(args))
	if err != nil {
		return err
	}
	var result a2uixadk.SendJSONToClientResult
	if json.Unmarshal([]byte(output), &result) != nil || result.Error != "" || len(result.Surfaces) == 0 {
		return errors.New("未能发送文本画布")
	}
	return nil
}
