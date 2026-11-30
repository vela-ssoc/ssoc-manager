---
name: a2ui-canvas
description: SSOC AI 助手的 A2UI v1.0 使用手册：Basic 与 Playground 目录选择、当前 SSOC 组件选型、图表格式、Basic 交互模板、数据真实性和常见错误。生成或修正 A2UI 画布时参考；通用的每轮交付要求以程序系统提示词为准。
---

# A2UI 画布手册

## 0. 使用规则

1. 组件定义按 A2UI v1.0 的扁平数组发送；每个组件有唯一 `id`，父子关系用 `child` 或 `children` 引用，不能内联嵌套。
2. 每个 Surface 必须有 `id: "root"` 的根组件。Basic Surface 通常以 `Card` 为根；Playground 的单视图可直接以展示组件为根，组合面板通常以 `Column` 为根。
3. `Card.child` 只能引用一个组件；Basic 目录中需要多个子项时，用 `Column` 或 `Row` 组织。
4. 新建 Surface 时显式填写组件清单中对应的 `catalogId`。省略后前端默认 Basic，Playground 专用组件将无法按预期解析。
5. 同一 Surface 始终使用同一个目录。需要不同目录的内容（例如 Playground 图表和 Basic 按钮）必须放在不同 Surface；一次提交可以包含多个
   Surface。
6. 首次展示同批发送 `createSurface` 和包含 `root` 的 `updateComponents`。更新已存在 Surface 时沿用原目录和组件 ID；
   `updateComponents` 添加或替换指定 ID 的组件定义，不是整棵组件树的全量替换。只更新绑定数据时可用 `updateDataModel`。
7. 组件 ID 使用字母开头，只包含字母、数字和下划线，并在 Surface 内唯一。
8. `Text.text` 必须是字符串；图表的 `y`、饼图的 `value`、资源卡的容量值必须是数字。只有展示文案中的数字才按需格式化为字符串。
9. 所有业务数值必须来自真实查询结果；示例中的数字只说明结构，禁止复制到实际业务回答。
10. 当前后端示例使用 `version: "v1.0"`；新回答使用新的 Surface ID。更新或删除历史 Surface 时，只使用已知 ID、原目录和已有组件。

## 1. 消息格式

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "overview",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "overview",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "answer"
        },
        {
          "id": "answer",
          "component": "Text",
          "text": "已查询到结果。"
        }
      ]
    }
  },
  {
    "version": "v1.0",
    "updateDataModel": {
      "surfaceId": "overview",
      "path": "/total",
      "value": 1284
    }
  },
  {
    "version": "v1.0",
    "deleteSurface": {
      "surfaceId": "overview"
    }
  }
]
```

- `updateDataModel` 省略 `path` 时表示整体替换数据模型。
- 首次展示必须 `createSurface` + `updateComponents` 同批发出。

## 2. 组件属性

### 布局

| 组件      | 属性                                                                                                                                         |
|-----------|----------------------------------------------------------------------------------------------------------------------------------------------|
| `Card`    | `child`（必填，单个子组件 id）                                                                                                               |
| `Column`  | `children`（必填，id 数组）、`align`（start/center/end/stretch）、`justify`（start/center/end/spaceBetween/spaceAround/spaceEvenly/stretch） |
| `Row`     | `children`（必填）、`align`、`justify`                                                                                                       |
| `List`    | `children`（必填，id 数组或模板对象）、`direction`（vertical/horizontal）、`align`                                                           |
| `Divider` | `axis`（horizontal/vertical）                                                                                                                |
| `Tabs`    | `tabs: [{"title":"标签","child":"组件id"}]`                                                                                                  |
| `Modal`   | `trigger`（触发组件 id，如按钮）、`content`（弹层内容 id）                                                                                   |

### 展示

| 组件          | 属性                                                                                                                                                                           |
|---------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `Text`        | `text`（必填，字符串，支持简单 Markdown）、`variant`（body/caption）                                                                                                           |
| `Icon`        | `name`（必填）：当前前端明确映射 `info` / `check` / `warning` / `error` / `close` / `delete` / `lock` / `pause` / `play`。其它名称可能显示为问号回退图标，不要使用未映射的名称 |
| `Image`       | `url`（必填）、`description`、`fit`（contain/cover/fill/none/scaleDown）、`variant`（icon/avatar/smallFeature/mediumFeature/largeFeature/header）                              |
| `Video`       | `url`（必填）、`posterUrl`                                                                                                                                                     |
| `AudioPlayer` | `url`（必填）、`description`                                                                                                                                                   |

`weight`（数字）可用在 `Row`/`Column` 的直接子组件上，等价于 flex-grow。等宽卡片写 `weight: 1`。

### 交互

| 组件            | 属性                                                                                                                                                           |
|-----------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `Button`        | `child`（必填，文案 `Text` 的 id）、`variant`（default/primary/borderless）、`action`（必填）                                                                  |
| `TextField`     | `label`、`value`、`placeholder`、`variant`（shortText/longText/number/obscured）                                                                               |
| `ChoicePicker`  | `label`、`options`（`[{"label":"…","value":"…"}]`）、`variant`（mutuallyExclusive/multipleSelection）、`value`、`displayStyle`（checkbox/chips）、`filterable` |
| `Slider`        | `label`、`min`、`max`、`value`、`steps`                                                                                                                        |
| `CheckBox`      | `label`、`value`                                                                                                                                               |
| `DateTimeInput` | `label`、`value`（ISO 8601，未设置时写空串）、`enableDate`、`enableTime`、`min`、`max`                                                                         |

按钮动作只能指向 agent：

```json
{
  "action": {
    "event": {
      "name": "query_agents",
      "userMessage": "查询所选范围的探针",
      "context": {
        "scope": {
          "path": "/scope"
        }
      }
    }
  }
}
```

按钮应提供描述点击结果的 `userMessage`。`context` 里的值可以是字面量，也可以是 `{"path":"/数据模型路径"}` 绑定。

### SSOC Playground 专用组件

当前 Playground 子集的 `catalogId` 是 `https://copilotkit.ai/a2ui/catalogs/playground/v1`。它包含专用展示组件和本项目实现的 `Column`、`Grid`、`Section` 布局组件，但不包含 `Card`、`Row` 等 Basic 组件。查询到组件 Schema 后按返回定义构造；不要使用旧版 `Chart` 组件。

| 组件                   | SSOC 场景                               | 主要属性                                                         |
|------------------------|-----------------------------------------|------------------------------------------------------------------|
| `Column`               | 纵向组织标题、分组和视图；可作为组合面板的 root | `children: ChildList`                                       |
| `Grid`                 | 响应式排列互补的指标卡、图表或明细组件   | `children: ChildList`                                            |
| `Section`              | 为一组相关视图添加标题和可选说明         | `title`、`children: ChildList`；可选 `subtitle`                  |
| `Heading`              | Playground Surface 的标题               | `text`；可选 `eyebrow`、`subtitle`、`level`                      |
| `Stat`                 | 单个关键数值                            | `label`、`value`；可选 `delta`、`caption`                        |
| `Progress`             | 目标、预算或覆盖率等 0–100 进度         | `value`；可选 `label`、`caption`                                 |
| `LineChart`            | 按时间变化的趋势                        | `data: [{x, y, series?}]`；可选 `title`、`subtitle`              |
| `BarChart`             | 不同设备、类别、机房等之间的比较        | `data: [{x, y, series?}]`；可选 `title`、`subtitle`              |
| `PieChart`             | 同一整体内互斥类别的构成                | `data: [{label, value}]`；可选 `title`、`subtitle`               |
| `Table`                | 多条同类记录的扫描、比较和字段核对      | `columns`、`rows`；可选 `caption`、`columnSizing`、`dividers`、`stickyHeader`、`emptyLabel` |
| `ResourceUsageCard`    | 单台主机、磁盘或挂载点的已用 / 可用容量 | `title`、`state`；ready 时还需 `used`、`available`、`unit`       |
| `DeviceStatusOverview` | 同一查询范围内探针当前在线 / 离线总览   | `scope`、`online`、`offline`；可选 `other`、`summary`、`actions` |

Playground 组件可在同一 Surface 中组合：`Column` 纵向组织内容，`Grid` 响应式排列互补视图，`Section` 标注分析分组。布局组件的 `children` 使用同一 Surface 内组件 ID 的扁平引用，不要内联组件对象。图表自身的 `title`、`subtitle` 用于表达指标和口径。一个回答需要 Playground 图表和 Basic 按钮时，分别创建不同目录的 Surface。`DeviceStatusOverview` 已内置受支持的下一步操作，不要重复添加一组按钮。

### 按业务意图选择组件

- **探针当前状态**：用户要在线 / 离线概览时，用 `DeviceStatusOverview`；状态数量必须来自同一统计范围、同一次查询，未统计的状态不要填
  0。只有用户关心构成比例且类别互斥、分母完整时，才用 `PieChart`。
- **连接历史或资源随时间变化**：时间字段、范围和粒度明确且至少有 3 个有效点时，用 `LineChart`。按时间升序提供数据；少于 3
  个点时改用 `Stat` 或说明数据不足。
- **节点、机房或类别比较 / 排名**：指标、单位和统计范围一致时用 `BarChart`。`x` 表示类别，`y` 表示真实数值；多系列时用`series`
  区分，并确保比较有意义。
- **多条同类记录**：用户需要逐条扫描或比较时，优先使用 Playground `Table`，无需等用户明确说“表格”。`columns` 是列标签数组，`rows` 是二维标量数组；每行单元格数量与顺序必须对应列。不要把每条记录拆成一个 Text，也不要在同一 Grid 中重复展示表格与图表的相同数据。
- **磁盘 / 内存容量构成**：同一资源有同单位的真实已用和可用值时，用 `ResourceUsageCard`；只有可靠使用率时可用 `Progress` 或
  `Stat`，不能从不完整数据推算容量。
- **单一指标**：用 `Stat`；单个对象详情或少量需要解释的字段用分组信息组件。
- 简单问答、单一指标或单一明细请求使用单视图。若数据支持多个互补且有意义的分析维度，可组合主视图和任意数量的辅助视图，不设固定数量上限；每个视图必须回答不同问题，不重复展示同一数据。
- 尽可能从已核实的数据集派生多个视图，避免为每个视图重复查询。明确区分事件数、唯一对象数和当前状态数；各视图分别标明范围、粒度、单位与统计口径。
- 不要为了“高级感”强行画图或增加视图；无数据、范围不一致、分母不可靠时，不画空图、不编造数据，改用恰当指标或说明限制。

`LineChart` 和 `BarChart` 的 `data` 每项必须包含 `x` 和数值型 `y`，`series` 为可选字符串。时间序列按时间排序；多系列的相同
`x` 应保持一致的类别语义。`PieChart` 的 `value` 必须是同单位的非负数，类别互斥且总量可靠；不要传负值或用饼图表达趋势、跨资源比较。`Table` 当前只支持字面量列定义和字符串、数字、布尔值或空值单元格，不支持组件单元格、模板、动态绑定或函数；空值展示为占位符，不能编造补齐。

## 3. 可复制模板

以下示例只说明消息结构，示例中的时间、数量和主机名均为虚构占位内容，不得作为业务结果展示。业务回答必须先查真实数据。

### 3.1 Basic 目录的指标卡回退示例

仅在需要 Basic 布局或 Playground 组件不适配时使用。能用 Playground `Stat`、图表或 SSOC 专用组件清晰表达的数据结果，优先用对应组件，不要默认把所有数据做成
Text 卡片。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "overview",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "overview",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "col"
        },
        {
          "id": "col",
          "component": "Column",
          "children": [
            "title",
            "metrics"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "探针概况"
        },
        {
          "id": "metrics",
          "component": "Row",
          "children": [
            "m1",
            "m2",
            "m3"
          ]
        },
        {
          "id": "m1",
          "component": "Card",
          "child": "m1c",
          "weight": 1
        },
        {
          "id": "m1c",
          "component": "Column",
          "children": [
            "m1t",
            "m1v"
          ]
        },
        {
          "id": "m1t",
          "component": "Text",
          "text": "探针总数",
          "variant": "caption"
        },
        {
          "id": "m1v",
          "component": "Text",
          "text": "1,284"
        },
        {
          "id": "m2",
          "component": "Card",
          "child": "m2c",
          "weight": 1
        },
        {
          "id": "m2c",
          "component": "Column",
          "children": [
            "m2t",
            "m2v"
          ]
        },
        {
          "id": "m2t",
          "component": "Text",
          "text": "在线",
          "variant": "caption"
        },
        {
          "id": "m2v",
          "component": "Text",
          "text": "1,131"
        },
        {
          "id": "m3",
          "component": "Card",
          "child": "m3c",
          "weight": 1
        },
        {
          "id": "m3c",
          "component": "Column",
          "children": [
            "m3t",
            "m3v"
          ]
        },
        {
          "id": "m3t",
          "component": "Text",
          "text": "在线率",
          "variant": "caption"
        },
        {
          "id": "m3v",
          "component": "Text",
          "text": "88.1%"
        }
      ]
    }
  }
]
```

### 3.2 趋势折线

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "agent_trend",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "agent_trend",
      "components": [
        {
          "id": "root",
          "component": "LineChart",
          "title": "近 7 天连接记录数",
          "subtitle": "按天统计；数值为记录数，不代表当前在线设备数",
          "data": [
            {
              "x": "11-18",
              "y": 120
            },
            {
              "x": "11-19",
              "y": 118
            },
            {
              "x": "11-20",
              "y": 131
            },
            {
              "x": "11-21",
              "y": 127
            },
            {
              "x": "11-22",
              "y": 133
            },
            {
              "x": "11-23",
              "y": 129
            },
            {
              "x": "11-24",
              "y": 131
            }
          ]
        }
      ]
    }
  }
]
```

### 3.3 类别柱状图

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "broker_compare",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "broker_compare",
      "components": [
        {
          "id": "root",
          "component": "BarChart",
          "title": "各机房在线探针数",
          "subtitle": "同一统计时点、同一状态口径",
          "data": [
            {
              "x": "上海",
              "y": 120
            },
            {
              "x": "北京",
              "y": 98
            },
            {
              "x": "深圳",
              "y": 76
            }
          ]
        }
      ]
    }
  }
]
```

### 3.4 构成饼图

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "status_distribution",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "status_distribution",
      "components": [
        {
          "id": "root",
          "component": "PieChart",
          "title": "探针状态分布",
          "subtitle": "同一范围内统计；类别互斥且覆盖完整",
          "data": [
            {
              "label": "在线",
              "value": 120
            },
            {
              "label": "离线",
              "value": 15
            },
            {
              "label": "未激活",
              "value": 5
            }
          ]
        }
      ]
    }
  }
]
```

### 3.5 设备状态总览

查询 `DeviceStatusOverview` 的 Schema 并按返回示例构造。`scope` 必须是用户能理解的真实范围；`online`、`offline` 和可选的
`other` 必须来自同一次查询。只提供当前确实支持的 `actions`。

### 3.6 多维分析面板

以下数字仅为结构示例，不得用于业务回答。多视图应来自同一批已核实的数据，且每个视图回答不同问题。按数据价值增减视图，不设固定数量上限。

```json
[
  {"version":"v1.0","createSurface":{"surfaceId":"offline_analysis","catalogId":"https://copilotkit.ai/a2ui/catalogs/playground/v1"}},
  {"version":"v1.0","updateComponents":{"surfaceId":"offline_analysis","components":[
    {"id":"root","component":"Column","children":["heading","summary_grid","analysis_section","detail_section"]},
    {"id":"heading","component":"Heading","text":"近 7 天离线节点分析","subtitle":"示例口径：近 7 天发生过断开事件的唯一节点"},
    {"id":"summary_grid","component":"Grid","children":["offline_count","event_count"]},
    {"id":"offline_count","component":"Stat","label":"涉及节点","value":24,"caption":"按节点去重"},
    {"id":"event_count","component":"Stat","label":"断开事件","value":31,"caption":"同一节点可多次断开"},
    {"id":"analysis_section","component":"Section","title":"趋势与分布","subtitle":"事件趋势与节点分类是不同维度" ,"children":["chart_grid"]},
    {"id":"chart_grid","component":"Grid","children":["daily_events","by_broker"]},
    {"id":"daily_events","component":"LineChart","title":"每日断开事件数","subtitle":"事件数不等于唯一离线节点数","data":[
      {"x":"日期 1","y":3},
      {"x":"日期 2","y":5},
      {"x":"日期 3","y":4}
    ]},
    {"id":"by_broker","component":"BarChart","title":"各中继节点涉及的唯一节点数","subtitle":"按节点去重；同一统计范围","data":[
      {"x":"中继 A","y":10},
      {"x":"中继 B","y":8},
      {"x":"中继 C","y":6}
    ]},
    {"id":"detail_section","component":"Section","title":"涉及的节点","subtitle":"下表是记录明细，不重复图表的汇总值","children":["offline_table"]},
    {"id":"offline_table","component":"Table","caption":"近 7 天发生过断开事件的探针","columns":["探针","中继节点","最近断开"],"rows":[
      ["探针 A","中继 A","日期 2 10:30"],
      ["探针 B","中继 B","日期 3 14:20"]
    ],"columnSizing":"equal","emptyLabel":"没有符合条件的节点"}
  ]}}
]
```

用户说“近 7 天离线节点”时，先区分历史断开事件和当前仍离线节点；不要混用两种口径。

### 3.7 Basic 目录表格回退（3 列 2 行）

仅当同一 Surface 必须包含 Basic 交互组件或 Playground `Table` 不适用时使用此结构。普通多条记录优先用 Playground `Table`，不要把每行拆成独立的 Text 组件。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "query_offline",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "query_offline",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "col"
        },
        {
          "id": "col",
          "component": "Column",
          "children": [
            "title",
            "head",
            "list",
            "note"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "离线探针（共 37 台，示例展示 2 台）"
        },
        {
          "id": "head",
          "component": "Row",
          "children": [
            "h1",
            "h2",
            "h3"
          ]
        },
        {
          "id": "h1",
          "component": "Text",
          "text": "机器码",
          "variant": "caption",
          "weight": 2
        },
        {
          "id": "h2",
          "component": "Text",
          "text": "中继节点",
          "variant": "caption",
          "weight": 2
        },
        {
          "id": "h3",
          "component": "Text",
          "text": "最后心跳",
          "variant": "caption",
          "weight": 3
        },
        {
          "id": "list",
          "component": "List",
          "children": [
            "r1",
            "r2"
          ]
        },
        {
          "id": "r1",
          "component": "Row",
          "children": [
            "r1c1",
            "r1c2",
            "r1c3"
          ]
        },
        {
          "id": "r1c1",
          "component": "Text",
          "text": "a1b2c3d4",
          "weight": 2
        },
        {
          "id": "r1c2",
          "component": "Text",
          "text": "本地开发",
          "weight": 2
        },
        {
          "id": "r1c3",
          "component": "Text",
          "text": "2026-11-24 09:12:31",
          "weight": 3
        },
        {
          "id": "r2",
          "component": "Row",
          "children": [
            "r2c1",
            "r2c2",
            "r2c3"
          ]
        },
        {
          "id": "r2c1",
          "component": "Text",
          "text": "e5f6a7b8",
          "weight": 2
        },
        {
          "id": "r2c2",
          "component": "Text",
          "text": "生产-华东",
          "weight": 2
        },
        {
          "id": "r2c3",
          "component": "Text",
          "text": "2026-11-23 22:40:05",
          "weight": 3
        },
        {
          "id": "note",
          "component": "Text",
          "text": "实际回答需说明总数、当前展示条数及是否截断",
          "variant": "caption"
        }
      ]
    }
  }
]
```

### 3.8 详情（分组）

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "broker_local_dev",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "broker_local_dev",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "col"
        },
        {
          "id": "col",
          "component": "Column",
          "children": [
            "title",
            "g1",
            "d1",
            "g2"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "中继节点：本地开发"
        },
        {
          "id": "g1",
          "component": "Column",
          "children": [
            "g1a",
            "g1b"
          ]
        },
        {
          "id": "g1a",
          "component": "Row",
          "children": [
            "g1ak",
            "g1av"
          ]
        },
        {
          "id": "g1ak",
          "component": "Text",
          "text": "状态",
          "variant": "caption",
          "weight": 1
        },
        {
          "id": "g1av",
          "component": "Text",
          "text": "在线",
          "weight": 3
        },
        {
          "id": "g1b",
          "component": "Row",
          "children": [
            "g1bk",
            "g1bv"
          ]
        },
        {
          "id": "g1bk",
          "component": "Text",
          "text": "活跃子流",
          "variant": "caption",
          "weight": 1
        },
        {
          "id": "g1bv",
          "component": "Text",
          "text": "12",
          "weight": 3
        },
        {
          "id": "d1",
          "component": "Divider"
        },
        {
          "id": "g2",
          "component": "Column",
          "children": [
            "g2a"
          ]
        },
        {
          "id": "g2a",
          "component": "Row",
          "children": [
            "g2ak",
            "g2av"
          ]
        },
        {
          "id": "g2ak",
          "component": "Text",
          "text": "最后心跳",
          "variant": "caption",
          "weight": 1
        },
        {
          "id": "g2av",
          "component": "Text",
          "text": "2026-11-24 09:15:02",
          "weight": 3
        }
      ]
    }
  }
]
```

### 3.9 表单（必须带 updateDataModel）

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "query_agent",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "query_agent",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "col"
        },
        {
          "id": "col",
          "component": "Column",
          "children": [
            "title",
            "scope",
            "days",
            "submit_btn"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "请补充查询条件"
        },
        {
          "id": "scope",
          "component": "ChoicePicker",
          "label": "查询范围",
          "options": [
            {
              "label": "探针",
              "value": "agent"
            },
            {
              "label": "中继",
              "value": "broker"
            },
            {
              "label": "CMDB 资产",
              "value": "cmdb"
            }
          ],
          "value": {
            "path": "/scope"
          }
        },
        {
          "id": "days",
          "component": "Slider",
          "label": "最近几天",
          "min": 1,
          "max": 30,
          "value": {
            "path": "/days"
          }
        },
        {
          "id": "submit_text",
          "component": "Text",
          "text": "开始查询"
        },
        {
          "id": "submit_btn",
          "component": "Button",
          "variant": "primary",
          "child": "submit_text",
          "action": {
            "event": {
              "name": "query_agents",
              "userMessage": "按所选范围查询最近几天的探针",
              "context": {
                "scope": {
                  "path": "/scope"
                },
                "days": {
                  "path": "/days"
                }
              }
            }
          }
        }
      ]
    }
  },
  {
    "version": "v1.0",
    "updateDataModel": {
      "surfaceId": "query_agent",
      "value": {
        "scope": "agent",
        "days": 7
      }
    }
  }
]
```

注意：表单控件的 `value` 必须绑定 `{"path":"/字段名"}`，并在同一批里用 `updateDataModel` 给出初始值，否则控件是空的。

### 3.10 确认

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "confirm_kill",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "confirm_kill",
      "components": [
        {
          "id": "root",
          "component": "Card",
          "child": "col"
        },
        {
          "id": "col",
          "component": "Column",
          "children": [
            "title",
            "desc",
            "btns"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "确认结束子流？"
        },
        {
          "id": "desc",
          "component": "Text",
          "text": "将结束探针 a1b2c3d4 上的 3 条子流，可重新建立连接。",
          "variant": "caption"
        },
        {
          "id": "btns",
          "component": "Row",
          "children": [
            "ok_btn",
            "cancel_btn"
          ]
        },
        {
          "id": "ok_text",
          "component": "Text",
          "text": "确认结束"
        },
        {
          "id": "ok_btn",
          "component": "Button",
          "variant": "primary",
          "child": "ok_text",
          "action": {
            "event": {
              "name": "kill_substream",
              "userMessage": "确认结束子流",
              "context": {
                "confirmed": true
              }
            }
          }
        },
        {
          "id": "cancel_text",
          "component": "Text",
          "text": "取消"
        },
        {
          "id": "cancel_btn",
          "component": "Button",
          "child": "cancel_text",
          "action": {
            "event": {
              "name": "kill_substream",
              "userMessage": "取消结束子流",
              "context": {
                "confirmed": false
              }
            }
          }
        }
      ]
    }
  }
]
```

## 4. 高级用法（谨慎使用）

### 动态绑定

任意 `DynamicString` / `DynamicNumber` 字段都可以写成 `{"path":"/数据模型路径"}`：

```json
{
  "id": "v",
  "component": "Text",
  "text": {
    "path": "/total"
  }
}
```

配合 `updateDataModel` 只改数据、不动布局：

```json
{
  "version": "v1.0",
  "updateDataModel": {
    "surfaceId": "overview",
    "path": "/total",
    "value": 1300
  }
}
```

只在"同一张画布反复刷新数值"时使用；一次性的展示直接写字面量更稳。

### 列表模板

`List.children` 可以是模板对象，从数据模型里的数组生成行：

```json
{
  "id": "list",
  "component": "List",
  "children": {
    "componentId": "row_tpl",
    "path": "/items"
  }
}
```

`path` 指向数组，数组元素是"组件属性对象"，`componentId` 是模板组件 id。相对绑定用 `{"path":"name"}`
（相对当前元素）。这个特性对数据模型结构要求严格，**不确定时优先用静态 `children` 数组**。

## 5. 常见错误

| 错误                                                       | 后果                                      | 正确做法                                                               |
|------------------------------------------------------------|-------------------------------------------|------------------------------------------------------------------------|
| `children` 里直接写组件对象                                | 校验失败                                  | 写 id 字符串数组                                                       |
| 忘记 `root` 或误以为 root 必须是 Card                      | 画布空白或目录不匹配                      | Basic Surface 通常以 Card 为根；Playground 可直接以所选专用组件为 root |
| Playground 布局组件的 `children` 内联组件对象              | 子组件无法解析                            | 在扁平 `components` 数组定义组件，`children` 只写同 Surface 的 ID      |
| `Card.child` 写成数组                                      | 校验失败                                  | 只能一个 id，多个内容先包 `Column`                                     |
| 组件 `id` 重复                                             | 校验失败                                  | 全画布唯一                                                             |
| Playground Surface 未指定 `catalogId`                      | 前端按 Basic 目录解析，专用组件无法渲染   | 使用清单中的 Playground catalog ID                                     |
| 对已存在的 surface 再 `createSurface`                      | 报"surface 已存在"                        | 改用 `updateComponents`                                                |
| 同一 Surface 混用 Basic 与 Playground 组件                 | 目录解析或渲染失败                        | 不同目录使用不同 Surface；一次回答允许提交多个 Surface                 |
| `Text.text` 传数字或对象                                   | 校验失败                                  | 转成字符串                                                             |
| 使用旧版 `Chart` / `chart_type` / `x_axis` / `series` 格式 | 当前目录没有该组件，Schema 校验或渲染失败 | 使用 `LineChart`、`BarChart`、`PieChart` 及其 `data` 格式              |
| 图表数值写成格式化字符串                                   | 图表 Schema 或绘制异常                    | `y` 和 `value` 使用 JSON 数字；仅展示文案才格式化                      |
| `PieChart` 含负数、类别重叠或分母不全                      | 占比有误导性                              | 只传同一整体中互斥、完整、非负且同单位的数据                           |
| 表单 `value` 写死字面量                                    | 用户输入不回传                            | 绑 `{"path":"/字段"}` 并配 `updateDataModel`                           |
| 空结果画空表格                                             | 用户以为查询出错                          | 画说明卡片                                                             |
