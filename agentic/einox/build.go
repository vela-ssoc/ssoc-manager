package einox

import (
	"context"

	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"
)

type Validator interface {
	Validate(any) error
}

type EinoToolNewer interface {
	NewEinoTool(ctx context.Context, btf BaseToolFactory, sess Session) ([]tool.BaseTool, error)
}

type BaseToolFactory struct {
	valid Validator
}

func NewBaseToolFactory(valid Validator) BaseToolFactory {
	return BaseToolFactory{valid: valid}
}

func (f BaseToolFactory) Builder() *BaseToolBuilder {
	return &BaseToolBuilder{btf: f}
}

type BaseToolBuilder struct {
	btf     BaseToolFactory
	tools   []tool.BaseTool
	lastErr error
}

func (b *BaseToolBuilder) Add[T, D any](name, desc string, f utils.InvokeFunc[T, D], opts ...utils.Option) *BaseToolBuilder {
	fn := b.enhance(f)
	if tl, err := utils.InferTool(name, desc, fn, opts...); err != nil {
		b.lastErr = err
	} else {
		b.tools = append(b.tools, tl)
	}

	return b
}

func (b *BaseToolBuilder) Build() ([]tool.BaseTool, error) {
	return b.tools, b.lastErr
}

func (b *BaseToolBuilder) enhance[T, D any](f utils.InvokeFunc[T, D]) utils.InvokeFunc[T, D] {
	return func(ctx context.Context, input T) (D, error) {
		if vf := b.btf.valid; vf != nil {
			if err := vf.Validate(input); err != nil {
				var zero D
				return zero, err
			}
		}

		return f(ctx, input)
	}
}

func NewBaseTools(ctx context.Context, btf BaseToolFactory, sess Session, tools []EinoToolNewer) ([]tool.BaseTool, error) {
	ts := make([]tool.BaseTool, 0, len(tools))
	for _, t := range tools {
		tl, err := t.NewEinoTool(ctx, btf, sess)
		if err != nil {
			return nil, err
		}
		ts = append(ts, tl...)
	}

	return ts, nil
}
