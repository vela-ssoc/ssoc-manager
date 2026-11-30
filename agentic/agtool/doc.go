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
package agtool
