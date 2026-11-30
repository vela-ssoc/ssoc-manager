# 聊天 A2UI 目录

Basic 使用 `tmc/a2ui` 自带的官方目录。`reference/copilotkit-playground-catalog.json` 是 [Playground 官方目录](https://a2ui-playground.copilotkit.ai/catalog.json) 的原样快照，不参与嵌入或运行。

`copilotkit-subset-catalog.json` 是本项目支持的 Playground 子集。保留上游 ID 和组件名称，只开放前端实际实现的属性；当前不支持 Playground 数据绑定和函数。`Column`、`Grid`、`Section` 用于组合视图，`Table` 支持字面量 columns/rows，不支持上游的子组件单元格、模板和动态绑定。新增组件时，从参考快照摘取所需定义，更新 `anyComponent`、`resources/devui/src/features/ai-chat/playground-catalog.tsx`、系统提示词和 A2UI SKILL，并增加 Schema/渲染校验。

每张 Surface 固定使用一个目录。未写目录 ID 时默认 Basic。Playground 子集额外提供项目本地的 `ResourceUsageCard`（容量构成）与 `DeviceStatusOverview`（当前设备状态和快捷查询）。查询 `DeviceStatusOverview` 的 Schema 会附带完整示例，示例数值仅用于说明结构。两套目录共用一个 Eino 工具：同一 run 内首帧发快照，后续操作发增量，重新创建时再发快照。
