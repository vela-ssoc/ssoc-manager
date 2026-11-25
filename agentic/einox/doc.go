// Package einox 提供 eino 工具构建的通用脚手架。
//
// 与具体业务无关，只回答三个问题：
//
//   - 一次 run 需要哪些上下文（[Session]）；
//   - 怎样批量构建工具并统一做入参校验（[BaseToolBuilder]）；
//   - 事件往哪里发（[Emitter]）。
//
// 工具工厂通常实现 [EinoToolNewer]，每收到一次 run 就产出本次 run 专用的工具实例，
// 这样工具内部就不用担心跨 run 串数据。
package einox
