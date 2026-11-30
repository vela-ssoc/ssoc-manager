package a2uixstate

import (
	"context"
	"slices"
	"sync"

	"github.com/tmc/a2ui"
)

// Memory 是 Store 的内存实现，适合开发、测试和单进程部署。
type Memory struct {
	mutex sync.Mutex
	data  map[string]map[string][]a2ui.AgentMessage
}

func NewMemory() *Memory {
	return &Memory{
		data: make(map[string]map[string][]a2ui.AgentMessage, 16),
	}
}

func (mem *Memory) Load(_ context.Context, threadID string) (map[string][]a2ui.AgentMessage, error) {
	mem.mutex.Lock()
	defer mem.mutex.Unlock()

	surfaces := mem.data[threadID]
	out := make(map[string][]a2ui.AgentMessage, len(surfaces))
	for surfaceID, ops := range surfaces {
		out[surfaceID] = slices.Clone(ops)
	}

	return out, nil
}

func (mem *Memory) Save(_ context.Context, threadID, surfaceID string, ops []a2ui.AgentMessage) error {
	mem.mutex.Lock()
	defer mem.mutex.Unlock()

	surfaces := mem.data[threadID]
	if surfaces == nil {
		surfaces = make(map[string][]a2ui.AgentMessage, 4)
		mem.data[threadID] = surfaces
	}
	surfaces[surfaceID] = slices.Clone(ops)

	return nil

}

func (mem *Memory) Delete(_ context.Context, threadID, surfaceID string) error {
	mem.mutex.Lock()
	defer mem.mutex.Unlock()

	surfaces := mem.data[threadID]
	delete(surfaces, surfaceID)
	if len(surfaces) == 0 {
		delete(mem.data, threadID)
	}

	return nil
}
