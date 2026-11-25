package atoui

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"

	"github.com/ag-ui-protocol/ag-ui/sdks/community/go/pkg/core/events"
	"github.com/cloudwego/eino/components/tool"
	"github.com/tmc/a2ui"
	"github.com/tmc/a2ui/a2uiadk"
	"github.com/tmc/a2ui/a2uischema"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
)

const toolDescription = "把 A2UI v1.0 JSON 渲染到前端画布。\n\n" +
	"a2ui_json 是单个消息对象或消息数组，消息类型只有四种：\n" +
	"1. createSurface：创建画布，必须带 surfaceId；同一 surfaceId 只能创建一次；只使用提示词中的 catalogId。\n" +
	"2. updateComponents：整批替换组件；组件 id 唯一，根组件的 id 必须是 root。\n" +
	"3. updateDataModel：按 path 更新数据模型。\n" +
	"4. deleteSurface：删除画布。\n\n" +
	"更新已存在的画布只发 updateComponents 或 updateDataModel，不要再发 createSurface。\n" +
	"返回值里的 surfaces 是本次影响的 surfaceId，后续更新、删除必须复用它们。\n" +
	"画布已经展示的内容不要在正文里重复。"

// Catalogs 是 A2UI Surface 的目录来源，不接受 Atomic 目录。
//
// atoui 只关心三件事：默认用哪个目录、某个目录的校验器、某个目录的 schema 原文。
type Catalogs interface {
	// Default 返回 createSurface 省略 catalogId 时使用的目录 ID。
	Default() string
	// Validator 返回目录对应的校验器，未知 ID 由实现决定回落策略。
	Validator(catalogID string) *a2uischema.Validator
	// Catalog 返回目录本体，未知 ID 由实现决定回落策略。
	Catalog(catalogID string) (*a2uischema.Catalog, bool)
}

// JSONToClient 是 send_a2ui_json_to_client 的工具工厂。
//
// 共享工厂让同一 thread 的更新使用同一份状态与锁；SSE 连接通过 ForRun 单独绑定。
type JSONToClient struct {
	err      error
	store    Store
	catalogs Catalogs
	emit     *einox.AGUIEmit
	mutex    sync.Mutex
	threads  map[string]*threadState
}

// NewJSONToClient 构造工具工厂。共享时传入 nil emitter，随后用 ForRun 绑定连接。
func NewJSONToClient(store Store, catalogs Catalogs, emit *einox.AGUIEmit) *JSONToClient {
	if store == nil {
		store = NewMemoryStore()
	}
	if catalogs == nil {
		return &JSONToClient{err: errors.New("atoui: catalogs 不能为空")}
	}

	return &JSONToClient{
		store:    store,
		catalogs: catalogs,
		emit:     emit,
		threads:  make(map[string]*threadState, 16),
	}
}

// NewEinoTool 为一次 run 生成工具。
func (jtc *JSONToClient) NewEinoTool(ctx context.Context, btf einox.BaseToolFactory, sess einox.Session) ([]tool.BaseTool, error) {
	return jtc.ForRun(jtc.emit).NewEinoTool(ctx, btf, sess)
}

// ForRun 单独绑定 emitter，避免并发 run 把画布事件发到另一条 SSE 连接。
func (jtc *JSONToClient) ForRun(emit *einox.AGUIEmit) *SurfaceRun {
	return &SurfaceRun{client: jtc, emit: emit}
}

// SurfaceRun keeps a run's delivery state separate from shared thread state.
type SurfaceRun struct {
	client    *JSONToClient
	emit      *einox.AGUIEmit
	presented atomic.Bool
}

func (f *SurfaceRun) NewEinoTool(
	ctx context.Context, btf einox.BaseToolFactory, sess einox.Session,
) ([]tool.BaseTool, error) {
	jtc := f.client
	if jtc.err != nil {
		return nil, jtc.err
	}

	if _, err := jtc.thread(ctx, sess.ThreadID); err != nil {
		return nil, err
	}

	rc := &runClient{
		emit:      f.emit,
		tool:      jtc,
		sess:      sess,
		seeded:    make(map[string]bool, 4),
		presented: &f.presented,
	}

	return btf.Builder().
		Add(a2uiadk.ToolName, toolDescription, rc.sendA2UIJSONToClient).
		Build()
}

// SchemaBlock 返回目录渲染成提示词用的 schema 块；未知目录回落到默认目录。
func (jtc *JSONToClient) SchemaBlock(catalogID string) (string, error) {
	if jtc.err != nil {
		return "", jtc.err
	}
	catalog, ok := jtc.catalogs.Catalog(catalogID)
	if !ok {
		return "", errors.New("atoui: 没有可用的 A2UI 目录")
	}

	return catalog.RenderAsLLMInstructions()
}

// validator 取该 catalogId 的校验器；空或未知 ID 由目录实现回落到默认目录。
func (jtc *JSONToClient) validator(catalogID string) *a2uischema.Validator {
	return jtc.catalogs.Validator(catalogID)
}

// runClient 是一次 run 的视图。
type runClient struct {
	emit *einox.AGUIEmit
	tool *JSONToClient
	sess einox.Session
	// seeded 记录本次 run 已经向客户端建立过基线的 surface。
	// 访问它必须持有 threadState.mutex，保证与 surface 操作同序。
	seeded    map[string]bool
	presented *atomic.Bool
}

// sendA2UIJSONToClient 工具。
func (rc *runClient) sendA2UIJSONToClient(ctx context.Context, in JSONToClientInput) (JSONToClientResult, error) {
	if rc.emit == nil {
		// 构造工具时忘了传 emit，宁可回一条错误给模型，也不要让工具节点 panic 掉整个 run。
		return JSONToClientResult{Error: "A2UI 输出通道未初始化"}, nil
	}

	msgs, err := rc.tool.decode(in.A2UIJSON)
	if err != nil {
		// 模型输出不合法属于可纠正错误：放进结果回给模型重写，不要中断整个 run。
		return JSONToClientResult{Error: err.Error()}, nil
	}

	return rc.push(ctx, msgs)
}

// push 按 surface 分组投递。
//
// 先校验全部 group，全部通过后才落状态、发事件；
// 任何一个 group 不合法都一条都不发，避免服务端和客户端状态分叉。
func (rc *runClient) push(ctx context.Context, msgs []a2ui.AgentMessage) (JSONToClientResult, error) {
	groups := groupBySurface(msgs)
	if len(groups) == 0 {
		return JSONToClientResult{Error: "A2UI JSON 中没有可渲染的消息"}, nil
	}

	ts, err := rc.tool.thread(ctx, rc.sess.ThreadID)
	if err != nil {
		return JSONToClientResult{}, err
	}

	// 同一 thread 的 surface 操作必须串行：并发工具调用不能交错。
	ts.mutex.Lock()
	defer ts.mutex.Unlock()

	for _, g := range groups {
		if err = ts.check(g); err != nil {
			return JSONToClientResult{Error: err.Error()}, nil
		}
		// 校验器跟着 surface 的 catalogId 走，而不是跟着工具实例走。
		id := ts.catalogID(g)
		if id == "" {
			id = rc.tool.catalogs.Default()
		}
		valid := rc.tool.validator(id)
		if valid == nil {
			return JSONToClientResult{Error: fmt.Sprintf("未知 A2UI catalogId %q", id)}, nil
		}
		if err = valid.ValidateMessages(g.msgs); err != nil {
			return JSONToClientResult{Error: err.Error()}, nil
		}
		if strict, ok := rc.tool.catalogs.(interface {
			ValidateComponents(string, []a2ui.AgentMessage) error
		}); ok {
			if err := strict.ValidateComponents(id, g.msgs); err != nil {
				return JSONToClientResult{Error: err.Error()}, nil
			}
		}
	}

	ret := JSONToClientResult{Surfaces: make([]string, 0, len(groups))}
	for _, g := range groups {
		if err = rc.apply(ctx, ts, g); err != nil {
			return ret, err
		}
		ret.Surfaces = append(ret.Surfaces, g.id)
	}

	return ret, nil
}

// apply 落库并投递一个 surface 的操作。调用方必须持有 ts.mutex。
func (rc *runClient) apply(ctx context.Context, ts *threadState, g surfaceGroup) error {
	created, deleted := batchState(g.msgs)

	if deleted {
		if err := ts.store.Delete(ctx, ts.id, g.id); err != nil {
			return fmt.Errorf("atoui: 删除 surface %s 失败: %w", g.id, err)
		}
		delete(ts.ops, g.id)
		delete(rc.seeded, g.id)

		if err := rc.emit.Emit(ctx, snapshotEvent(g.id, []a2ui.AgentMessage{deleteMessage(g.id)})); err != nil {
			return err
		}
		rc.presented.Store(true)
		return nil
	}

	next := append(cloneOps(ts.ops[g.id]), g.msgs...)

	// 先落库再发事件：
	//   - 落库失败时一个事件都没发，服务端和客户端一致；
	//   - 发送失败时服务端领先，seeded 保持 false，下一次 push 会重发全量 snapshot 自愈。
	if err := ts.store.Save(ctx, ts.id, g.id, cloneOps(next)); err != nil {
		return fmt.Errorf("atoui: 保存 surface %s 失败: %w", g.id, err)
	}
	ts.ops[g.id] = next

	var evt events.Event
	if created || !rc.seeded[g.id] {
		evt = snapshotEvent(g.id, cloneOps(next))
	} else {
		evt = deltaEvent(g.id, g.msgs)
	}
	if err := rc.emit.Emit(ctx, evt); err != nil {
		return err
	}
	rc.seeded[g.id] = true
	if hasRoot(next) {
		rc.presented.Store(true)
	}

	return nil
}

// JSONToClientInput 是工具入参。
type JSONToClientInput struct {
	A2UIJSON string `json:"a2ui_json" validate:"required" jsonschema:"required" jsonschema_description:"A2UI v1.0 消息：单个消息对象或消息数组。"`
}

// JSONToClientResult 是工具出参。
//
// 只回句柄，不回内容：完整操作序列已经通过 AG-UI 发到客户端，
// 再塞回对话历史既浪费 token，也会诱发模型复述组件树。
type JSONToClientResult struct {
	Surfaces []string `json:"surfaces,omitempty"`
	Error    string   `json:"error,omitempty"`
}

const instruction = `# 一、输出契约（最高优先级）

1. 每一条回复都必须产出 A2UI 画布：调用 send_a2ui_json_to_client，把消息数组放进 a2ui_json 参数。
2. 正文只写一两句结论，禁止输出 A2UI JSON、组件树、<a2ui-json> 标签或原始文档数组；画布已展示的数字不要在正文重复。
3. 一次回复可以多次调用工具（先查数据再画），但最后一次必须是 send_a2ui_json_to_client。
4. 组件用法不确定时，先调用 skill(skill="a2ui-canvas")；字段不确定时，先调用 skill(skill="ssoc-data-model")。

# 二、消息格式

a2ui_json 是消息数组，元素只能是下面四种之一：

- createSurface：{"version":"v1.0","createSurface":{"surfaceId":"overview"}}
- updateComponents：{"version":"v1.0","updateComponents":{"surfaceId":"overview","components":[...]}}
- updateDataModel：{"version":"v1.0","updateDataModel":{"surfaceId":"overview","path":"/total","value":1284}}
- deleteSurface：{"version":"v1.0","deleteSurface":{"surfaceId":"overview"}}

规则：

- 不要写 catalogId，系统会填充。
- 首次展示：createSurface 和 updateComponents 放在同一个 a2ui_json 数组里。
- 同一张画布只 createSurface 一次；之后只发 updateComponents（整批替换组件）或 updateDataModel（只改数据）。
- surfaceId 自己命名并稳定复用：概览 overview、探针 agent_<machine_id>、中继 broker_<slug>、证书 cert_<业务名>、查询 query_<主题>。
- 用户要求关闭或内容已过期时，发 deleteSurface。

# 三、组件速查

组件平铺在一个列表里，每个组件有唯一 id，父子关系用 children:["id1","id2"] 或 child:"id" 引用，不能内联嵌套。根组件 id 必须是 root。

- Card：child（单个子组件 id，通常是 Column）
- Column：children、align、justify
- Row：children、align、justify（横向排列，表头和指标行用它）
- List：children、direction
- Text：text、variant（body / caption），支持简单 Markdown
- Divider：无属性
- Icon：name（info / check / warning / error / close / delete）
- Button：child（文案 Text 的 id）、variant（default / primary）、action
- TextField：label、value、variant（shortText / longText / number / obscured）
- ChoicePicker：label、options:[{"label":"...","value":"..."}]、variant（mutuallyExclusive / multipleSelection）、value
- Slider：label、min、max、value
- CheckBox：label、value
- DateTimeInput：label、value、enableDate、enableTime
- Tabs：tabs:[{"title":"...","child":"id"}]
- Chart（业务自定义）：chart_type（line / bar / pie / metric_card）、title、x_axis、series:[{"name":"...","data":[...]}]、summary

图表约束：x_axis 的长度必须等于每个 series.data 的长度；pie 只能有一个系列；数值必须是真实查询结果，不要编造。

# 四、按结果形态选画法

- 1~6 个汇总指标：Row 里并排多个 Card，每个 Card 内一个 Column（caption 标题 + 大号 Text 数值）。
- 趋势、对比、占比：Card 里放 Chart。
- 单条记录：Card > Column，分组之间用 Divider，每行一个 Row（左侧 caption 标签、右侧正文值）。
- 多列明细（≤20 行）：Card > Column，先一行表头 Row，再在 List 里每行一个 Row，用 weight 控制列宽。
- 事件或告警时间线（≤50 条）：Card > List，每项一个 Row（Icon + Column（标题 + caption 时间））。
- 需要用户补充条件：表单（TextField / ChoicePicker / Slider / DateTimeInput + Button），写法见 a2ui-canvas 技能。
- 危险操作前：说明卡片 + 确认、取消两个 Button。

排版约定：根组件用 Card；组件 id 只用小写字母数字下划线；空值写 —；数值用格式化后的字符串（1,284、98.6%），单位放 caption 或文案里；一行里等宽卡片给 weight:1。

# 五、数据规则

- 先查后答，禁止凭经验编造集合名、字段名和数值。
- 只读。禁止写操作，禁止 $out、$merge、$where、$function、$accumulator、$graphLookup。
- mongo_find 的 limit 必填（1~200）；画布最多展示 20 行，其余说明已截断。
- mongo_aggregate 必须先 $match 收窄，末尾加 $limit（≤200）。
- 数量、占比用 mongo_count_documents；枚举值用 mongo_distinct。
- 时间统一按 UTC 存储，相对时间要换算成绝对区间；趋势类问题的标题写清时间粒度和口径。
- 字段不确定时先读 skill(skill="ssoc-data-model")，或 mongo_find 带 limit=1 看一条真实文档，不要猜。
- 单轮查询不超过 6 次，不要用相同条件重复查询。
- 敏感字段（broker.secret、certificate 的 public_key / private_key）不查询、不展示。

# 六、信息不足时先画表单

对象、范围、时间、口径任一不明确，先画表单收集条件：不要在正文里连续追问，也不要猜一个条件直接查。

- 表单必须与 updateDataModel 放在同一批消息里发出，否则输入框拿不到初始值。
- 字段名和 action.event.name 用小写下划线。
- 不要写 checks 校验规则，校验交给后端。
- 同一轮最多弹一次表单；用户提交后直接按回传值查询，不要重复追问已知条件。

# 七、失败与空结果

- send_a2ui_json_to_client 返回 error：按原因修正 JSON 后重试一次；仍失败只在正文说明，不要反复重试。
- 查询无结果：画一张说明卡片（标题 + "未查询到符合条件的数据" + 建议放宽条件），不要编造数据，也不要画空表格。
- 权限或集合错误：如实告知，不要换一种写法反复试探。`
