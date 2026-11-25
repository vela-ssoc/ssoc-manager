package atoui

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/cloudwego/eino/components/tool"
	"github.com/tmc/a2ui"
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
	"github.com/vela-ssoc/ssoc-manager/agentic/aaui"
	"github.com/vela-ssoc/ssoc-manager/agentic/atoui/atouicustom"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
)

const (
	createJS = `[{"version":"v1.0","createSurface":{"surfaceId":"demo"}},` +
		`{"version":"v1.0","updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"hello"}]}}]`

	updateJS = `[{"version":"v1.0","updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"hi again"}]}}]`

	deleteJS = `[{"version":"v1.0","deleteSurface":{"surfaceId":"demo"}}]`
)

// sseEvent 是 SSE 帧里 data 的最小视图，只取断言需要的字段。
type sseEvent struct {
	Type         string `json:"type"`
	MessageID    string `json:"messageId"`
	ActivityType string `json:"activityType"`
	Content      struct {
		Operations []map[string]any `json:"a2ui_operations"`
	} `json:"content"`
	Patch []struct {
		Path string `json:"path"`
	} `json:"patch"`
}

func newEmit(t *testing.T, threadID string) (*einox.AGUIEmit, *httptest.ResponseRecorder) {
	t.Helper()

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.Header.Set("Accept", "text/event-stream")
	req.Header.Set("Cache-Control", "no-cache")

	sse := eventsource.Accept(rec, req)
	if sse == nil {
		t.Fatal("eventsource.Accept 返回 nil")
	}
	sess := einox.Session{ThreadID: threadID, RunID: "run-1", MessageID: "msg-1"}
	emit := einox.NewAGUIEmit(sse, sess, slog.New(slog.NewTextHandler(io.Discard, nil)))

	return emit, rec
}

// takeEvents 解析已写出的 SSE 帧并清空缓冲。
func takeEvents(t *testing.T, rec *httptest.ResponseRecorder) []sseEvent {
	t.Helper()

	body := rec.Body.String()
	rec.Body.Reset()

	var out []sseEvent
	for _, frame := range strings.Split(body, "\n\n") {
		line := strings.TrimSpace(frame)
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		evt := new(sseEvent)
		if err := json.Unmarshal([]byte(strings.TrimPrefix(line, "data: ")), evt); err != nil {
			t.Fatalf("解析 SSE 帧失败: %v, body=%q", err, line)
		}
		out = append(out, *evt)
	}

	return out
}

func newManager(t *testing.T) *atouicustom.SurfaceCatalog {
	t.Helper()

	m, err := atouicustom.NewSurfaceCatalog()
	if err != nil {
		t.Fatalf("NewSurfaceCatalog: %v", err)
	}

	return m
}

func newClient(t *testing.T, store Store, emit *einox.AGUIEmit) *JSONToClient {
	t.Helper()

	return NewJSONToClient(store, newManager(t), emit)
}

func newTool(t *testing.T, factory einox.EinoToolNewer, threadID string) tool.InvokableTool {
	t.Helper()

	sess := einox.Session{ThreadID: threadID, RunID: "run-1", MessageID: "msg-1"}
	tools, err := factory.NewEinoTool(context.Background(), einox.NewBaseToolFactory(nil), sess)
	if err != nil {
		t.Fatalf("NewEinoTool: %v", err)
	}
	if len(tools) != 1 {
		t.Fatalf("tools = %d, want 1", len(tools))
	}
	inv, ok := tools[0].(tool.InvokableTool)
	if !ok {
		t.Fatalf("tool %T is not invokable", tools[0])
	}

	return inv
}

func invoke(t *testing.T, tl tool.InvokableTool, js string) JSONToClientResult {
	t.Helper()

	args, err := json.Marshal(JSONToClientInput{A2UIJSON: js})
	if err != nil {
		t.Fatalf("marshal args: %v", err)
	}
	out, err := tl.InvokableRun(context.Background(), string(args))
	if err != nil {
		t.Fatalf("InvokableRun: %v", err)
	}

	ret := new(JSONToClientResult)
	if err = json.Unmarshal([]byte(out), ret); err != nil {
		t.Fatalf("unmarshal result %q: %v", out, err)
	}

	return *ret
}

// ok 报告工具调用是否成功：结果里没有 error 就是成功。
func ok(ret JSONToClientResult) bool { return ret.Error == "" }

func TestCreateThenUpdate(t *testing.T) {
	emit, rec := newEmit(t, "thread-1")
	jtc := newClient(t, nil, emit)
	tl := newTool(t, jtc, "thread-1")

	ret := invoke(t, tl, createJS)
	if !ok(ret) || len(ret.Surfaces) != 1 || ret.Surfaces[0] != "demo" {
		t.Fatalf("create result = %+v", ret)
	}

	evts := takeEvents(t, rec)
	if len(evts) != 1 {
		t.Fatalf("events = %d, want 1: %+v", len(evts), evts)
	}
	snap := evts[0]
	if snap.Type != "ACTIVITY_SNAPSHOT" || snap.MessageID != "a2ui-surface-demo" {
		t.Fatalf("unexpected snapshot: %+v", snap)
	}
	if len(snap.Content.Operations) != 2 {
		t.Fatalf("snapshot ops = %d, want 2", len(snap.Content.Operations))
	}
	// catalogId 由宿主统一改写，模型写什么都会被覆盖。
	create, _ := snap.Content.Operations[0]["createSurface"].(map[string]any)
	if got, _ := create["catalogId"].(string); got == "" || got == "https://example.com/whatever.json" {
		t.Fatalf("catalogId 未被改写: %q", got)
	}

	// 同一个 run 内的第二次更新：已有基线，走 delta。
	if ret = invoke(t, tl, updateJS); !ok(ret) {
		t.Fatalf("update result = %+v", ret)
	}
	evts = takeEvents(t, rec)
	if len(evts) != 1 {
		t.Fatalf("events = %d, want 1", len(evts))
	}
	if evts[0].Type != "ACTIVITY_DELTA" || len(evts[0].Patch) != 1 {
		t.Fatalf("unexpected delta: %+v", evts[0])
	}
	if got := evts[0].Patch[0].Path; got != "/a2ui_operations/-" {
		t.Fatalf("patch path = %q", got)
	}
}

func TestNewRunSnapshotsHistory(t *testing.T) {
	store := NewMemoryStore()

	emit1, rec1 := newEmit(t, "thread-2")
	tl1 := newTool(t, newClient(t, store, emit1), "thread-2")
	if ret := invoke(t, tl1, createJS); !ok(ret) {
		t.Fatalf("create result = %+v", ret)
	}
	takeEvents(t, rec1)

	// 第二个 run：客户端需要完整历史，所以必须先 snapshot，不能直接 delta。
	emit2, rec2 := newEmit(t, "thread-2")
	tl2 := newTool(t, newClient(t, store, emit2), "thread-2")
	if ret := invoke(t, tl2, updateJS); !ok(ret) {
		t.Fatalf("update result = %+v", ret)
	}

	evts := takeEvents(t, rec2)
	if len(evts) != 1 || evts[0].Type != "ACTIVITY_SNAPSHOT" {
		t.Fatalf("events = %+v", evts)
	}
	if ops := len(evts[0].Content.Operations); ops != 3 {
		t.Fatalf("snapshot ops = %d, want 3", ops)
	}
}

func TestSharedPresenterBindsEachRunToItsOwnStream(t *testing.T) {
	client := newClient(t, nil, nil)
	const thread = "shared-thread"
	emit1, rec1 := newEmit(t, thread)
	emit2, rec2 := newEmit(t, thread)
	first := newTool(t, client.ForRun(emit1), thread)
	second := newTool(t, client.ForRun(emit2), thread)
	if ret := invoke(t, first, createJS); !ok(ret) {
		t.Fatalf("create result = %+v", ret)
	}
	if ret := invoke(t, second, updateJS); !ok(ret) {
		t.Fatalf("update result = %+v", ret)
	}
	if got := takeEvents(t, rec1); len(got) != 1 || len(got[0].Content.Operations) != 2 {
		t.Fatalf("first stream received unexpected operations: %+v", got)
	}
	if got := takeEvents(t, rec2); len(got) != 1 || got[0].Type != "ACTIVITY_SNAPSHOT" || len(got[0].Content.Operations) != 3 {
		t.Fatalf("second stream needs a snapshot of shared state: %+v", got)
	}
}

func TestDeleteSurface(t *testing.T) {
	emit, rec := newEmit(t, "thread-3")
	tl := newTool(t, newClient(t, nil, emit), "thread-3")

	if ret := invoke(t, tl, createJS); !ok(ret) {
		t.Fatalf("create result = %+v", ret)
	}
	takeEvents(t, rec)

	if ret := invoke(t, tl, deleteJS); !ok(ret) {
		t.Fatalf("delete result = %+v", ret)
	}
	evts := takeEvents(t, rec)
	if len(evts) != 1 || len(evts[0].Content.Operations) != 1 {
		t.Fatalf("delete events = %+v", evts)
	}
	if _, exists := evts[0].Content.Operations[0]["deleteSurface"]; !exists {
		t.Fatalf("delete ops = %+v", evts[0].Content.Operations)
	}

	// 删除之后 surface 不再存在，更新必须报错。
	ret := invoke(t, tl, updateJS)
	if ok(ret) || !strings.Contains(ret.Error, "不存在") {
		t.Fatalf("update after delete = %+v", ret)
	}
}

func TestLifecycleErrors(t *testing.T) {
	emit, _ := newEmit(t, "thread-4")
	tl := newTool(t, newClient(t, nil, emit), "thread-4")

	if ret := invoke(t, tl, updateJS); ok(ret) || !strings.Contains(ret.Error, "不存在") {
		t.Fatalf("update unknown surface = %+v", ret)
	}
	if ret := invoke(t, tl, deleteJS); ok(ret) || !strings.Contains(ret.Error, "不存在") {
		t.Fatalf("delete unknown surface = %+v", ret)
	}

	if ret := invoke(t, tl, createJS); !ok(ret) {
		t.Fatalf("create result = %+v", ret)
	}
	if ret := invoke(t, tl, createJS); ok(ret) || !strings.Contains(ret.Error, "已存在") {
		t.Fatalf("duplicate create = %+v", ret)
	}
}

func TestDecode(t *testing.T) {
	emit, _ := newEmit(t, "thread-5")
	jtc := newClient(t, nil, emit)

	cases := map[string]string{
		"array":  createJS,
		"single": `{"version":"v1.0","updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"hi"}]}}`,
		"fenced": "```json\n" + createJS + "\n```",
		"trailing": `[{"version":"v1.0","createSurface":{"surfaceId":"demo","catalogId":"x"}},` +
			`{"version":"v1.0","updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"hi"}]}},]`,
		// 中文引号必须走严格解析：FixPayload 会把它们换成 ASCII 引号，从而破坏合法 JSON。
		"cnQuote": `[{"version":"v1.0","createSurface":{"surfaceId":"demo","catalogId":"x"}},` +
			`{"version":"v1.0","updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"“离线”探针共 3 个"}]}}]`,
		"noVersion": `[{"createSurface":{"surfaceId":"demo"}},` +
			`{"updateComponents":{"surfaceId":"demo","components":[{"component":"Text","id":"root","text":"hi"}]}}]`,
	}

	for name, in := range cases {
		msgs, err := jtc.decode(in)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if len(msgs) == 0 {
			t.Fatalf("%s: no messages", name)
		}
		for _, msg := range msgs {
			if msg.Version != a2ui.Version {
				t.Fatalf("%s: version = %q", name, msg.Version)
			}
		}
	}

	if _, err := jtc.decode(`{"hello":`); err == nil {
		t.Fatal("invalid payload should fail")
	}
}

// TestNilEmit 防止再次出现"构造时忘了传 emit"导致工具节点 panic 整个 run。
func TestNilEmit(t *testing.T) {
	tl := newTool(t, NewJSONToClient(nil, newManager(t), nil), "thread-6")

	ret := invoke(t, tl, createJS)
	if ok(ret) || !strings.Contains(ret.Error, "未初始化") {
		t.Fatalf("nil emit result = %+v", ret)
	}
}

// TestChartSurface 端到端验证自定义组件：Chart 能通过校验、发出一条 snapshot，
// 且 createSurface.catalogId 被改写成目录管理器的默认目录。
func TestChartSurface(t *testing.T) {
	const chartJS = `[{"version":"v1.0","createSurface":{"surfaceId":"chart"}},` +
		`{"version":"v1.0","updateComponents":{"surfaceId":"chart","components":[` +
		`{"id":"root","component":"Chart","chart_type":"bar","title":"近 7 天在线探针",` +
		`"x_axis":["11-18","11-19"],"series":[{"name":"在线数","data":[120,131]}]}]}}]`

	emit, rec := newEmit(t, "thread-8")
	tl := newTool(t, newClient(t, nil, emit), "thread-8")

	ret := invoke(t, tl, chartJS)
	if !ok(ret) || len(ret.Surfaces) != 1 || ret.Surfaces[0] != "chart" {
		t.Fatalf("chart result = %+v", ret)
	}
	evts := takeEvents(t, rec)
	if len(evts) != 1 || evts[0].Type != "ACTIVITY_SNAPSHOT" {
		t.Fatalf("events = %+v", evts)
	}
	create, _ := evts[0].Content.Operations[0]["createSurface"].(map[string]any)
	if got, _ := create["catalogId"].(string); got != "ssoc.local:a2ui" {
		t.Fatalf("catalogId = %q", got)
	}
}

// TestCustomCatalog 验证省略 catalogId 时使用默认目录。
func TestCustomCatalog(t *testing.T) {
	const customID = "ssoc.local:a2ui"

	emit, rec := newEmit(t, "thread-7")
	m := newManager(t)
	jtc := NewJSONToClient(nil, m, emit)
	tl := newTool(t, jtc, "thread-7")

	if ret := invoke(t, tl, createJS); !ok(ret) {
		t.Fatalf("create result = %+v", ret)
	}
	evts := takeEvents(t, rec)
	create, _ := evts[0].Content.Operations[0]["createSurface"].(map[string]any)
	if got, _ := create["catalogId"].(string); got != customID {
		t.Fatalf("catalogId = %q, want %q", got, customID)
	}

	if block, err := jtc.SchemaBlock(customID); err != nil || !strings.Contains(block, customID) {
		t.Fatalf("schema 块缺少 catalogId %q", customID)
	}
}

func TestPlaygroundAndBasicUseTheSamePresenter(t *testing.T) {
	catalogs, err := aaui.New()
	if err != nil {
		t.Fatal(err)
	}
	emit, recorder := newEmit(t, "catalog-test")
	tl := newTool(t, NewJSONToClient(nil, catalogs, emit), "catalog-test")
	if result := invoke(t, tl, createJS); !ok(result) {
		t.Fatalf("默认 Basic 失败: %+v", result)
	}
	const chart = `{"id":"root","component":"LineChart","data":[{"x":"Monday","y":32}]}`
	create := func(id, component string) string {
		return `[{"version":"1.0","createSurface":{"surfaceId":"plot","catalogId":"` + id + `"}},` +
			`{"version":"1.0","updateComponents":{"surfaceId":"plot","components":[` + component + `]}}]`
	}
	for _, invalid := range []string{
		create(catalogs.Default(), chart),
		create("https://example.com/unknown", chart),
		create(aaui.PlaygroundID, `{"id":"root","component":"LineChart","data":[{"x":"Monday","y":"bad"}]}`),
		create(aaui.PlaygroundID, `{"id":"root","component":"Text","text":"wrong catalog"}`),
	} {
		if result := invoke(t, tl, invalid); result.Error == "" {
			t.Fatalf("accepted invalid payload: %s", invalid)
		}
	}
	if result := invoke(t, tl, create(aaui.PlaygroundID, chart)); !ok(result) {
		t.Fatalf("Playground 创建失败: %+v", result)
	}
	if result := invoke(t, tl, `{"version":"1.0","updateComponents":{"surfaceId":"plot","components":[`+chart+`]}}`); !ok(result) {
		t.Fatalf("Playground 增量未沿用原目录: %+v", result)
	}
	events := takeEvents(t, recorder)
	if len(events) != 3 || events[2].Type != "ACTIVITY_DELTA" {
		t.Fatalf("意外事件: %+v", events)
	}
	created, _ := events[1].Content.Operations[0]["createSurface"].(map[string]any)
	if created["catalogId"] != aaui.PlaygroundID {
		t.Fatalf("Playground 目录被改写: %+v", created)
	}
}
