package einox

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/cloudwego/eino/components/tool"
)

type rejectValidator struct{}

func (rejectValidator) Validate(any) error { return errors.New("limit 必须在 1~200") }

type echoInput struct{}

type carrierResult struct {
	Value string `json:"value,omitempty"`
	Error string `json:"error,omitempty"`
}

func (r *carrierResult) SetToolError(message string) { r.Error = message }

type plainResult struct {
	Value string
}

func TestEnhanceTurnsValidationErrorIntoMessage(t *testing.T) {
	builder := &BaseToolBuilder{btf: BaseToolFactory{valid: rejectValidator{}}}
	invoke := builder.enhance(func(context.Context, echoInput) (*carrierResult, error) {
		t.Fatal("校验失败时不应执行工具函数")
		return nil, nil
	})

	out, err := invoke(context.Background(), echoInput{})
	if err != nil {
		t.Fatalf("校验失败不应返回 error：%v", err)
	}
	if out == nil || !strings.Contains(out.Error, "limit") {
		t.Fatalf("应把校验信息写入 error 字段，实际：%+v", out)
	}
	if !strings.Contains(out.Error, "重试") {
		t.Fatalf("提示应引导模型重试，实际：%s", out.Error)
	}
}

func TestEnhanceFallsBackWhenResultCannotCarryError(t *testing.T) {
	builder := &BaseToolBuilder{btf: BaseToolFactory{valid: rejectValidator{}}}
	invoke := builder.enhance(func(context.Context, echoInput) (plainResult, error) {
		return plainResult{}, nil
	})

	if _, err := invoke(context.Background(), echoInput{}); err == nil {
		t.Fatal("无法承载错误的结果类型应保留原有的 error 行为")
	}
}

func TestEnhancePassesValidInputThrough(t *testing.T) {
	builder := &BaseToolBuilder{btf: BaseToolFactory{}}
	invoke := builder.enhance(func(context.Context, echoInput) (*carrierResult, error) {
		return &carrierResult{Value: "ok"}, nil
	})

	out, err := invoke(context.Background(), echoInput{})
	if err != nil || out.Value != "ok" || out.Error != "" {
		t.Fatalf("合法参数应原样执行：%+v, %v", out, err)
	}
}

type jsonInput struct {
	Collection string `json:"collection"`
	Limit      int    `json:"limit"`
}

func TestTolerateToolErrorReturnsMessageForBrokenJSON(t *testing.T) {
	builder := NewBaseToolFactory(nil).Builder()
	builder.Add("mongo_find", "test", func(context.Context, jsonInput) (*carrierResult, error) {
		t.Fatal("参数解析失败时不应执行业务函数")
		return nil, nil
	})

	tools, err := builder.Build()
	if err != nil {
		t.Fatal(err)
	}
	invokable, ok := tools[0].(tool.InvokableTool)
	if !ok {
		t.Fatalf("工具应可调用：%T", tools[0])
	}

	out, err := invokable.InvokableRun(context.Background(), `{"collection":"agent","limit":`)
	if err != nil {
		t.Fatalf("参数 JSON 写坏不应终止运行：%v", err)
	}
	if !strings.Contains(out, "error") || !strings.Contains(out, "JSON") {
		t.Fatalf("应返回可读的 JSON 错误说明，实际：%s", out)
	}
}

func TestTolerateToolErrorKeepsCancellation(t *testing.T) {
	builder := NewBaseToolFactory(nil).Builder()
	builder.Add("mongo_find", "test", func(ctx context.Context, _ jsonInput) (*carrierResult, error) {
		return nil, context.Canceled
	})

	tools, err := builder.Build()
	if err != nil {
		t.Fatal(err)
	}
	invokable := tools[0].(tool.InvokableTool)

	if _, err := invokable.InvokableRun(context.Background(), `{"collection":"agent","limit":1}`); !errors.Is(err, context.Canceled) {
		t.Fatalf("取消信号应继续向上传递，实际：%v", err)
	}
}

func TestCleanToolErrorStripsEinoPrefix(t *testing.T) {
	err := errors.New(`[LocalFunc] failed to unmarshal arguments in json, toolName=mongo_find, err="Syntax error at index 1"`)
	got := cleanToolError(err)
	if strings.Contains(got, "toolName=") || got != `Syntax error at index 1` {
		t.Fatalf("应只保留原因，实际：%q", got)
	}
}
