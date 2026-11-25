# 聊天 A2UI 目录

Basic 使用 `tmc/a2ui` 自带的官方目录。`reference/copilotkit-playground-catalog.json` 是 [Playground 官方目录](https://a2ui-playground.copilotkit.ai/catalog.json) 的原样快照，不参与嵌入或运行。

`copilotkit-subset-catalog.json` 是本项目支持的 Playground 子集。保留上游 ID 和属性名称，但仅开放前端实现的字面量属性；暂不支持 Playground 数据绑定、函数和布局组件。新增组件时，从参考快照摘出定义，更新 `anyComponent`、选择规则及 `resources/devui/src/features/ai-chat/playground-catalog.tsx`，再加校验测试。

每张 Surface 固定使用一个目录。未写目录 ID 时默认 Basic。两套目录共用一个 Eino 工具和原有 AG-UI Surface 事件。
