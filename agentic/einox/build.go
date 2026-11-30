package einox

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"

	"github.com/cloudwego/eino/components/tool"
	"github.com/cloudwego/eino/components/tool/utils"
	"github.com/cloudwego/eino/compose"
	"github.com/cloudwego/eino/schema"
)

type Validator interface {
	Validate(any) error
}

type EinoToolNewer interface {
	NewEinoTool(ctx context.Context, btf BaseToolFactory, sess Session) ([]tool.BaseTool, error)
}

// ToolErrorCarrier 让工具把「可修正的输入错误」写回结果。
//
// 参数校验失败、操作符写错这类问题应该交给模型自己改一次，
// 而不是返回 error 终止整轮运行；实现了该接口的输出类型会自动获得这个行为。
type ToolErrorCarrier interface {
	SetToolError(message string)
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
		b.tools = append(b.tools, tolerateToolError(tl))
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
				if result, ok := toolErrorResult[D]("参数校验失败：" + err.Error() + "；请修正参数后重试一次"); ok {
					return result, nil
				}
				var zero D
				return zero, err
			}
		}

		return f(ctx, input)
	}
}

// toolErrorResult 构造一个只带错误说明的结果值。
//
// 只有当输出类型实现了 ToolErrorCarrier 时才生效；
// 否则退回原来的行为，由调用方决定如何处理。
func toolErrorResult[D any](message string) (D, bool) {
	var zero D
	target := reflect.TypeOf(zero)
	if target == nil {
		return zero, false
	}

	var pointer reflect.Value
	if target.Kind() == reflect.Pointer {
		pointer = reflect.New(target.Elem())
	} else {
		pointer = reflect.New(target)
	}

	carrier, ok := pointer.Interface().(ToolErrorCarrier)
	if !ok {
		return zero, false
	}
	carrier.SetToolError(message)

	if target.Kind() == reflect.Pointer {
		return pointer.Interface().(D), true
	}
	return pointer.Elem().Interface().(D), true
}

// tolerateToolError 把「模型写坏的工具参数」转换成一段错误说明交回模型。
//
// eino 在解析参数 JSON 的阶段就会失败，此时业务函数还没执行；
// 这类错误原先会直接终止整轮运行，现在改为返回一条模型可见的工具结果。
// 客户端取消和中断信号仍然向上传递，保证停止生成、断线能正常结束。
func tolerateToolError(inner tool.InvokableTool) tool.InvokableTool {
	return &tolerantTool{inner: inner}
}

type tolerantTool struct {
	inner tool.InvokableTool
}

func (t *tolerantTool) Info(ctx context.Context) (*schema.ToolInfo, error) {
	return t.inner.Info(ctx)
}

func (t *tolerantTool) InvokableRun(ctx context.Context, argumentsInJSON string, opts ...tool.Option) (string, error) {
	output, err := t.inner.InvokableRun(ctx, argumentsInJSON, opts...)
	if err == nil {
		return output, nil
	}
	if _, ok := compose.IsInterruptRerunError(err); ok {
		return output, err
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return output, err
	}
	return toolErrorPayload(err), nil
}

// toolErrorPayload 生成工具结果里的错误说明，字段名与各工具的 error 字段保持一致。
func toolErrorPayload(err error) string {
	message := cleanToolError(err)
	hint := "；请修正参数后重试一次，不要原样重复提交"
	if strings.Contains(err.Error(), "failed to unmarshal") {
		hint = "；参数不是合法 JSON，常见原因是拼接时多了逗号、引号或括号。请重新生成完整的参数 JSON 后重试"
	}

	payload, marshalErr := json.Marshal(map[string]string{"error": message + hint})
	if marshalErr != nil {
		return `{"error":"工具参数解析失败，请检查参数格式后重试"}`
	}
	return string(payload)
}

// cleanToolError 去掉 eino 的包装前缀，只留下可读的原因。
func cleanToolError(err error) string {
	message := err.Error()
	if _, after, ok := strings.Cut(message, "err="); ok {
		message = after
	}
	message = strings.TrimSpace(message)
	message = strings.Trim(message, "\"")
	message = strings.TrimSpace(message)
	if message == "" {
		message = "工具调用失败"
	}
	return message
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
