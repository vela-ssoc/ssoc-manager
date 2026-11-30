package agtool

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/mongo"
)

// recoverable 把执行期错误整理成给模型看的说明。
//
// 只有「客户端主动取消」才继续向上返回 error；
// 其余错误（超时、字段不存在、类型不匹配等）交给模型修正后重试，
// 避免一次写错就让整轮对话失败。
func recoverable(err error, timeout time.Duration) (string, bool) {
	if err == nil {
		return "", false
	}
	if errors.Is(err, context.Canceled) {
		return "", false
	}
	if errors.Is(err, context.DeadlineExceeded) || mongo.IsTimeout(err) {
		return "查询超时（" + timeout.String() + "）：请收窄时间范围、先用 $match 过滤，" +
			"或减少 $lookup、$facet 和分组规模", true
	}
	return "MongoDB 执行失败：" + err.Error() +
		"；请检查字段名、操作符和数据类型是否与集合结构一致，修正后重试一次", true
}
