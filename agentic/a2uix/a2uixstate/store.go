package a2uixstate

import (
	"context"

	"github.com/tmc/a2ui"
)

type Store interface {
	Load(ctx context.Context, threadID string) (map[string][]a2ui.AgentMessage, error)
	Save(ctx context.Context, threadID, surfaceID string, ops []a2ui.AgentMessage) error
	Delete(ctx context.Context, threadID, surfaceID string) error
}
