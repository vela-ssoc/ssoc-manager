// Package agtool 提供一组只读的 MongoDB eino 工具。
//
// 用法：
//
//	mongo := agtool.NewMongo(pdb, agtool.MongoOptions{
//	    Models: []repository.CollectionInfer{model.Agent{}, model.Broker{}},
//	    Timeout: 10 * time.Second,
//	})
//	tools, err := mongo.NewEinoTool(ctx, factory, session)
//
// 集合白名单由 Models 决定；不在列表中的集合会被拒绝。
// Timeout 约束整次查询（包括后续批次），不配置时默认 10 秒。
// MongoDB 账号必须是只读账号。
//
// 所有查询在发送前都会做一次结构校验：
// 禁止写阶段和脚本操作符，检查阶段名、表达式操作符、排序方向和 $$ 变量，
// 聚合管道还会自动补 $limit（默认 200）并把过大的 $limit 收敛到上限。
//
// 可修正的错误不会中断运行：参数校验失败、filter/pipeline 写错、MongoDB 返回的
// 字段或操作符错误，都会写入结果里的 error 字段并附带替代写法，由模型修正后重试。
// 只有客户端主动取消（context.Canceled）才会向上返回 error。
package agtool
