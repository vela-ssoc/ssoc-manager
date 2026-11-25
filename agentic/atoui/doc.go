// Package atoui 把 A2UI 协议接到 AG-UI 上，为 eino 提供 send_a2ui_json_to_client 工具。
//
// # 职责
//
// 本包是 A2UI → AG-UI 的桥，而不是业务工具。它只做四件事：
//
//  1. 把模型给出的 A2UI JSON 解析成 []a2ui.AgentMessage（严格解析优先，修复兜底）；
//  2. 按 surfaceId 分组；
//  3. 以 thread 当前状态为准校验生命周期（能不能 create / update / delete）；
//  4. 包成 AG-UI activity 事件推给客户端，并把操作序列持久化。
//
// 业务工具（图表、表格、指标卡等）应当在代码里生成 A2UI 消息，再复用本包的投递逻辑，
// 而不是让模型直接写协议 JSON。
//
// # 投递契约
//
// 一张 surface 对应一个固定的 AG-UI activity messageId（"a2ui-surface-" + surfaceID）：
//
//   - ACTIVITY_SNAPSHOT：content 为 {"a2ui_operations": [...]}，覆盖该 surface 的完整操作序列；
//   - ACTIVITY_DELTA：JSON Patch，向 /a2ui_operations/- 追加增量操作。
//
// 客户端按 messageId 保存一份 content 文档。因此每条 surface 在一个 run 里的第一个事件
// 必须是 snapshot（即使它来自历史 thread），之后才能用 delta；否则新连接或重连的客户端
// 手里没有基线，patch 无处可落。snapshot 的语义是"整体重建"，不是"增量 replay 到旧状态"。
//
// # 状态归属
//
// thread 级的真实状态（每张 surface 的完整操作序列）由 [Store] 持有，跨 run、跨进程；
// run 级的"本次 run 是否已经给客户端建立过基线"只存在于 runClient 内。
// 两者不能合并，否则第二轮对话会误判 surface 是否存在。
//
// 同一 thread 的投递是串行的：并发工具调用不会交错改动同一张 surface。
package atoui
