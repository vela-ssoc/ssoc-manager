package restapi

import (
	"context"
	"encoding/json"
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
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
	"github.com/vela-ssoc/ssoc-manager/agentic/a2uix/a2uixschema"
	"github.com/vela-ssoc/ssoc-manager/agentic/atoui"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/service"
	"github.com/vela-ssoc/ssoc-manager/appv3/shipx"
	"github.com/xgfone/ship/v5"
)

type AI struct {
	svc           *service.AIChat
	skl           skill.Backend
	ui            *chatUI
	catalogTool   *a2uixschema.CatalogTool
	uiInstruction string
	tools         []einox.EinoToolNewer
	httpcli       *http.Client
	log           *slog.Logger
}

type chatRun struct {
	session einox.Session
	emit    *einox.AGUIEmit
	tools   einox.BaseToolFactory
	surface *atoui.SurfaceRun
}

func NewAI(
	svc *service.AIChat,
	skl gontainer.Optional[skill.Backend],
	store gontainer.Optional[atoui.Store],
	tools gontainer.Multiple[einox.EinoToolNewer],
	httpcli gontainer.Optional[*http.Client],
	log *slog.Logger,
) (*AI, error) {
	ui, err := newChatUI(store.Get())
	if err != nil {
		return nil, err
	}
	manager, err := a2uixschema.NewSchemaManager(false)
	if err != nil {
		return nil, fmt.Errorf("初始化 A2UI 目录: %w", err)
	}
	catalogTool := a2uixschema.NewCatalogTool(manager)
	instruction, err := buildA2UIInstruction(catalogTool)
	if err != nil {
		return nil, err
	}

	return &AI{
		svc: svc, skl: skl.Get(), ui: ui,
		catalogTool: catalogTool, uiInstruction: instruction,
		tools: tools, httpcli: httpcli.Get(), log: log,
	}, nil
}

func buildA2UIInstruction(catalogTool *a2uixschema.CatalogTool) (string, error) {
	roster, err := catalogTool.CatalogComponents()
	if err != nil {
		return "", fmt.Errorf("生成 A2UI 组件花名册: %w", err)
	}
	for _, catalog := range roster {
		slices.SortFunc(catalog.Components, func(a, b a2uixschema.A2UIComponentEntry) int {
			return strings.Compare(a.Component, b.Component)
		})
	}
	data, err := json.Marshal(roster)
	if err != nil {
		return "", fmt.Errorf("编码 A2UI 组件花名册: %w", err)
	}
	return `A2UI 输出契约：每一轮回复都必须调用 send_a2ui_json_to_client，提交有效的 A2UI 画布或画布更新。
先从花名册选组件，再调用 get_a2ui_components_schema 查询需要的定义。同一目录的组件一起查，只传本次需要的组件名。
查询工具使用 catalog_id；创建画布时用对应的 catalogId。一个 Surface 只用一个目录，更新时沿用原目录，根组件的 id 为 root。
Playground 组件只支持字面量属性，每个 Surface 放一个组件；需要多个时分别创建 Surface。
问候、澄清、无数据和工具失败也用 Basic Text 画布回复。画布校验失败时先修正再提交，必要时退回 Basic Text。
图表只用实际数据，不编造数值。不要在正文输出原始 A2UI JSON 或重复画布内容。

A2UI 组件花名册：
` + string(data), nil
}

func (ai *AI) RegisterHTTP(g shipx.RouteGroup) error {
	g.ExposeV3.Group.Route("/sse/ai/run").POST(ai.run)

	return nil
}

func (ai *AI) run(c *ship.Context) error {
	input := new(request.AIChatRunAgentInput)
	if err := c.Bind(input); err != nil {
		return err
	}

	w, r := c.Response(), c.Request()
	ctx := r.Context()
	sse := eventsource.Accept(w, r)
	if sse == nil {
		return ship.ErrUnsupportedMediaType
	}
	defer sse.Close()

	sess := einox.Session{
		ThreadID: input.ThreadID, RunID: input.RunID, MessageID: events.GenerateMessageID(),
	}
	emit := einox.NewAGUIEmit(sse, ai.log)
	run := chatRun{
		session: sess, emit: emit, tools: einox.NewBaseToolFactory(c.Validator),
		surface: ai.ui.surface.ForRun(emit),
	}
	// Eino can call a tool as soon as the runner starts, so announce the run before starting it.
	if err := emit.Emit(ctx, events.NewRunStartedEvent(sess.ThreadID, sess.RunID)); err != nil {
		return nil
	}

	llmcfg, err := ai.svc.LLM(ctx, input.Model)
	if err != nil {
		ai.failRun(ctx, run, err.Error())
		return nil
	}
	agent, err := ai.newAgent(ctx, input, llmcfg, run)
	if err != nil {
		if ctx.Err() != nil {
			return nil
		}
		ai.log.Error("初始化聊天 Agent 失败", "run_id", input.RunID, "err", err)
		// 上游错误可能包含请求细节，不直接回传给浏览器。
		ai.failRun(ctx, run, "无法初始化聊天，请稍后重试")
		return nil
	}

	agentCtx, stop := context.WithCancel(ctx)
	defer stop()
	runner := adk.NewRunner(agentCtx, adk.RunnerConfig{Agent: agent, EnableStreaming: true})
	reply, _, agentErr := collectChatReply(agentCtx, runner.Run(agentCtx, input.SchemaMessages()))
	stop()
	ai.finishRun(ctx, run, reply, agentErr)
	return nil
}

func (ai *AI) finishRun(ctx context.Context, run chatRun, reply string, agentErr error) {
	if ctx.Err() != nil {
		return
	}
	if agentErr != nil {
		ai.log.Error("AI 运行失败", "run_id", run.session.RunID, "err", agentErr)
		ai.failRun(ctx, run, "本轮回答未能完成，请稍后重试")
		return
	}
	// The actual delivery, not the model's tool call, decides whether a fallback is needed.
	if !run.surface.Presented() {
		if reply == "" {
			ai.failRun(ctx, run, "本轮没有生成可展示的回答，请重试")
			return
		}
		if err := run.surface.PresentText(ctx, run.session, reply); err != nil {
			ai.log.Warn("发送 A2UI 兜底回答失败", "err", err)
			ai.emitRunError(ctx, run, "无法展示本轮回答，请重试", false)
			return
		}
	}
	if err := run.emit.Emit(ctx, events.NewRunFinishedEvent(run.session.ThreadID, run.session.RunID)); err != nil && ctx.Err() == nil {
		ai.log.Warn("发送聊天完成事件失败", "err", err)
	}
}

func (ai *AI) failRun(ctx context.Context, run chatRun, message string) {
	if ctx.Err() != nil {
		return
	}
	err := run.surface.PresentText(ctx, run.session, message)
	if err != nil && ctx.Err() == nil {
		ai.log.Warn("发送 A2UI 错误画布失败", "err", err)
	}
	ai.emitRunError(ctx, run, message, err == nil)
}

func (ai *AI) emitRunError(ctx context.Context, run chatRun, message string, hasErrorSurface bool) {
	if ctx.Err() != nil {
		return
	}
	options := []events.RunErrorOption{events.WithRunID(run.session.RunID)}
	if hasErrorSurface {
		options = append(options, events.WithErrorCode("CHAT_ERROR_SURFACE"))
	}
	if err := run.emit.Emit(ctx, events.NewRunErrorEvent(message, options...)); err != nil && ctx.Err() == nil {
		ai.log.Warn("发送聊天错误失败", "err", err)
	}
}

func (ai *AI) newAgent(
	ctx context.Context, input *request.AIChatRunAgentInput, llmcfg *model.AIChatModel, run chatRun,
) (*adk.ChatModelAgent, error) {
	cm, err := openai.NewChatModel(ctx, &openai.ChatModelConfig{
		APIKey:     llmcfg.APIKey,
		BaseURL:    llmcfg.BaseURL,
		Model:      input.Model,
		HTTPClient: ai.httpcli,
	})
	if err != nil {
		return nil, fmt.Errorf("初始化聊天模型: %w", err)
	}

	factories := append(slices.Clone(ai.tools), ai.catalogTool, run.surface)
	tools, err := einox.NewBaseTools(ctx, run.tools, run.session, factories)
	if err != nil {
		return nil, fmt.Errorf("构建聊天工具: %w", err)
	}

	config := &adk.ChatModelAgentConfig{
		Name:        "ssoc-ai-chat",
		Description: "SSOC AI 助手",
		Instruction: strings.TrimSpace(llmcfg.Instruction + "\n\n" + ai.uiInstruction),
		Model:       cm,
		ToolsConfig: adk.ToolsConfig{
			ToolsNodeConfig: compose.ToolsNodeConfig{Tools: tools},
		},
		GenModelInput: literalModelInput,
		MaxIterations: llmcfg.IfMaxStep(40),
	}
	if ai.skl != nil {
		mid, err := skill.NewMiddleware(ctx, &skill.Config{Backend: ai.skl})
		if err != nil {
			return nil, fmt.Errorf("初始化技能中间件: %w", err)
		}
		config.Handlers = []adk.ChatModelAgentMiddleware{mid}
	}

	agent, err := adk.NewChatModelAgent(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("创建聊天 Agent: %w", err)
	}
	return agent, nil
}

// Eino 默认会用 session values 格式化指令；Schema 的 JSON 花括号必须保留原样。
func literalModelInput(_ context.Context, instruction string, input *adk.AgentInput) ([]*schema.Message, error) {
	if instruction == "" {
		return input.Messages, nil
	}
	messages := make([]*schema.Message, 0, len(input.Messages)+1)
	messages = append(messages, schema.SystemMessage(instruction))
	return append(messages, input.Messages...), nil
}
