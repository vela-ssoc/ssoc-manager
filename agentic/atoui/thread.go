package atoui

import (
	"context"
	"fmt"
	"sync"

	"github.com/tmc/a2ui"
)

// Store 持久化一个 thread 下每张 surface 的完整操作序列。
//
// 保存的是"从 createSurface 开始的全部操作"，而不是增量：
// 新 run、重连、刷新的客户端都要靠它重建画布。
type Store interface {
	Load(ctx context.Context, threadID string) (map[string][]a2ui.AgentMessage, error)
	Save(ctx context.Context, threadID, surfaceID string, ops []a2ui.AgentMessage) error
	Delete(ctx context.Context, threadID, surfaceID string) error
}

// MemoryStore 是 Store 的内存实现，适合开发、测试和单进程部署。
type MemoryStore struct {
	mu   sync.Mutex
	data map[string]map[string][]a2ui.AgentMessage
}

// NewMemoryStore 创建一个内存 Store。
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{data: make(map[string]map[string][]a2ui.AgentMessage, 4)}
}

func (ms *MemoryStore) Load(_ context.Context, threadID string) (map[string][]a2ui.AgentMessage, error) {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	surfaces := ms.data[threadID]
	out := make(map[string][]a2ui.AgentMessage, len(surfaces))
	for surfaceID, ops := range surfaces {
		out[surfaceID] = cloneOps(ops)
	}

	return out, nil
}

func (ms *MemoryStore) Save(_ context.Context, threadID, surfaceID string, ops []a2ui.AgentMessage) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	surfaces := ms.data[threadID]
	if surfaces == nil {
		surfaces = make(map[string][]a2ui.AgentMessage, 4)
		ms.data[threadID] = surfaces
	}
	surfaces[surfaceID] = cloneOps(ops)

	return nil
}

func (ms *MemoryStore) Delete(_ context.Context, threadID, surfaceID string) error {
	ms.mu.Lock()
	defer ms.mu.Unlock()

	surfaces := ms.data[threadID]
	delete(surfaces, surfaceID)
	if len(surfaces) == 0 {
		delete(ms.data, threadID)
	}

	return nil
}

// threadState 是一个 thread 的 surface 真相：每张 surface 的完整操作序列。
//
// 它跨 run 存在，是"surface 是否存在"的唯一判据；run 级的基线标记不在这里。
type threadState struct {
	mutex sync.Mutex
	id    string
	store Store
	ops   map[string][]a2ui.AgentMessage
}

// check 只判生命周期：新建的不能重名，更新的必须已存在。
//
// 消息内容的合法性交给 catalog 校验器，不在这里一条条判断。
func (ts *threadState) check(g surfaceGroup) error {
	exists := len(ts.ops[g.id]) > 0
	created, _ := batchState(g.msgs)

	switch {
	case created && exists:
		return fmt.Errorf("surface %q 已存在，更新请用 updateComponents 或 updateDataModel", g.id)
	case !created && !exists:
		return fmt.Errorf("surface %q 不存在，请先发送 createSurface", g.id)
	default:
		return nil
	}
}

// catalogID 返回该 surface 使用的 catalogId：新建看 createSurface，
// 更新看历史里第一条 createSurface。空字符串表示用默认目录。
func (ts *threadState) catalogID(g surfaceGroup) string {
	ops := ts.ops[g.id]
	if len(ops) > 0 && ops[0].CreateSurface != nil {
		return ops[0].CreateSurface.CatalogID
	}
	for _, msg := range g.msgs {
		if msg.CreateSurface != nil {
			return msg.CreateSurface.CatalogID
		}
	}

	return ""
}

// thread 返回 thread 的状态，首次访问时从 Store 加载。
func (jtc *JSONToClient) thread(ctx context.Context, threadID string) (*threadState, error) {
	jtc.mutex.Lock()
	ts, exists := jtc.threads[threadID]
	jtc.mutex.Unlock()
	if exists {
		return ts, nil
	}

	loaded, err := jtc.store.Load(ctx, threadID)
	if err != nil {
		return nil, fmt.Errorf("atoui: 加载 thread %s 的 surface 失败: %w", threadID, err)
	}

	ts = &threadState{
		id:    threadID,
		store: jtc.store,
		ops:   make(map[string][]a2ui.AgentMessage, len(loaded)),
	}
	for surfaceID, ops := range loaded {
		ts.ops[surfaceID] = cloneOps(ops)
	}

	jtc.mutex.Lock()
	defer jtc.mutex.Unlock()
	if existing, ok := jtc.threads[threadID]; ok {
		return existing, nil
	}
	jtc.threads[threadID] = ts

	return ts, nil
}

// Forget 丢弃进程内缓存的 thread 状态，不影响 Store 里的数据。
func (jtc *JSONToClient) Forget(threadID string) {
	jtc.mutex.Lock()
	defer jtc.mutex.Unlock()

	delete(jtc.threads, threadID)
}
