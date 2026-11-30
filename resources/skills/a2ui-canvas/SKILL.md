---
name: a2ui-canvas
description: SSOC AI 助手的 A2UI 界面构造手册：两个目录的分工、组件属性、表单绑定、欢迎页/澄清表单/多维仪表盘/明细表格的可复制模板和常见错误。系统提示词负责判断该做什么，本技能负责把它拼成界面。生成或修改 A2UI 画布前先读本技能。
---

# A2UI 界面构造手册

## 0. 怎么用这份技能

系统提示词已经规定：每轮必须交付 A2UI、先判断用户处境、数据要可视化、交互要用表单。本技能只回答**具体怎么拼**。

动手顺序：

1. 判断这一轮需要几个 Surface：只有可视化 → 一个 Playground；只有交互或文字 → 一个 Basic；两者都要 → 两个 Surface 同批提交。
2. 从第 5 节挑一个最接近的场景配方，复制骨架。
3. 用真实数据替换示例值，按第 4 节的视觉准则调整层次。
4. 提交前检查第 6 节的常见错误。

## 1. 硬规则

1. 组件是**扁平数组**：每个组件有唯一 `id`，父子关系用 `child` 或 `children` 引用 id，不能内联嵌套。
2. 每个 Surface 必须有 `id` 为 `root` 的根组件。
3. Basic Surface 通常以 `Card` 或 `Column` 为 root；Playground Surface 以 `Column` 为 root，单视图也可以直接以图表或
   `Table` 为 root。
4. 新建 Surface 时显式写 `catalogId`，否则前端按 Basic 解析，Playground 组件会渲染失败。
5. **一个 Surface 只能用一个目录**。Playground 图表和 Basic 表单/按钮必须拆成两个 Surface；一次工具调用可以提交多个
   Surface。
6. 首次展示在同一批消息里发送 `createSurface` 和含 `root` 的 `updateComponents`。更新已有 Surface 时沿用原目录和组件 id，用
   `updateComponents` 或 `updateDataModel`，不要重复 `createSurface`。
7. 组件 id 用字母开头，只含字母、数字、下划线，在 Surface 内唯一。
8. `Text.text` 必须是字符串；图表的 `y`、饼图 `value`、`Stat.value` 用数字。只有展示文案才格式化成字符串。
9. 业务数值必须来自真实查询结果；示例里的数字只说明结构，不能直接输出。
10. 版本号写 `v1.0`。组件 id 不要用连字符。

## 2. 两个目录的分工

| 目录       | catalogId                                                         | 负责                                     | 典型 root                    |
|------------|-------------------------------------------------------------------|------------------------------------------|------------------------------|
| Playground | `https://copilotkit.ai/a2ui/catalogs/playground/v1`               | 可视化：指标、图表、数据表、分组布局     | `Column`，或单个图表/`Table` |
| Basic      | `https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json` | 交互与文字：表单、按钮、说明、确认、详情 | `Card`，或 `Column`          |

判断口诀：**看数据用 Playground，点东西用 Basic。** 两者不能混在同一个 Surface，但可以在同一轮里并排出现。

## 3. 组件属性速查

### 3.1 Basic 目录

布局：

| 组件      | 属性                                                   |
|-----------|--------------------------------------------------------|
| `Card`    | `child`（必填，单个子组件 id）                         |
| `Column`  | `children`（必填，id 数组）、`align`、`justify`        |
| `Row`     | `children`（必填，id 数组）、`align`、`justify`        |
| `List`    | `children`（必填）、`direction`（vertical/horizontal） |
| `Divider` | `axis`（horizontal/vertical）                          |
| `Tabs`    | `tabs: [{"title":"标签","child":"组件id"}]`            |
| `Modal`   | `trigger`（触发组件 id）、`content`（弹层内容 id）     |

展示：

| 组件    | 属性                                                                                                |
|---------|-----------------------------------------------------------------------------------------------------|
| `Text`  | `text`（必填，字符串，支持简单 Markdown）、`variant`（body/caption）                                |
| `Icon`  | `name`（必填）。前端已映射：`info` `check` `warning` `error` `close` `delete` `lock` `pause` `play` |
| `Image` | `url`（必填）、`description`、`fit`、`variant`                                                      |

交互：

| 组件            | 属性                                                                                                                                                  |
|-----------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|
| `Button`        | `child`（必填，文案 `Text` 的 id）、`action`（必填）、`variant`（default/primary/borderless）                                                         |
| `TextField`     | `label`、`value`（必填）、`placeholder`、`variant`（shortText/longText/number/obscured）                                                              |
| `ChoicePicker`  | `options`、`value`（必填，**字符串数组**）、`variant`（mutuallyExclusive/multipleSelection）、`displayStyle`（checkbox/chips）、`filterable`、`label` |
| `Slider`        | `value`、`max`（必填）、`min`、`steps`、`label`                                                                                                       |
| `DateTimeInput` | `value`（必填，ISO 8601，空串表示未设置）、`enableDate`、`enableTime`、`min`、`max`、`label`                                                          |
| `CheckBox`      | `label`、`value`（必填）                                                                                                                              |

`weight` 只能用在 `Row` / `Column` 的直接子组件上，等价于 flex-grow，等宽按钮写 `weight: 1`。

### 3.2 Playground 目录

| 组件        | 用途                                 | 属性                                                                                                                    |
|-------------|--------------------------------------|-------------------------------------------------------------------------------------------------------------------------|
| `Column`    | 纵向组织整个面板，通常作 root        | `children`                                                                                                              |
| `Grid`      | 响应式排列并列卡片，窄屏自动折成单列 | `children`                                                                                                              |
| `Section`   | 给一组视图加标题和范围说明           | `title`、`children`；可选 `subtitle`                                                                                    |
| `Heading`   | 面板主标题                           | `text`；可选 `eyebrow`、`subtitle`、`level`                                                                             |
| `Stat`      | 单个关键数值                         | `label`、`value`；可选 `delta`、`caption`                                                                               |
| `Progress`  | 0 到 100 的进度                      | `value`；可选 `label`、`caption`                                                                                        |
| `LineChart` | 时间趋势                             | `data: [{x, y, series?}]`；可选 `title`、`subtitle`                                                                     |
| `BarChart`  | 类别比较或排名                       | `data: [{x, y, series?}]`；可选 `title`、`subtitle`                                                                     |
| `PieChart`  | 同一整体内的互斥构成                 | `data: [{label, value}]`；可选 `title`、`subtitle`                                                                      |
| `Table`     | 多条同类记录                         | `columns`（列名数组）、`rows`（二维标量数组）；可选 `caption`、`columnSizing`、`dividers`、`stickyHeader`、`emptyLabel` |

限制：

- Playground 子集没有 `Card`、`Row`、`Button`、表单控件，也不要使用旧版 `Chart`、`chart_type`、`x_axis`、`series` 这些字段。
- `Table` 只支持字面量列和字符串/数字/布尔/空值单元格，不支持组件单元格、模板和动态绑定；空值渲染为占位符，不要编造补齐。
- 每个视图的数据条件必须独立成立：`LineChart` 至少 3 个有效时间点并升序；`PieChart` 类别互斥、同单位、非负且分母完整；
  `BarChart` 类别同口径同单位。

### 3.3 表单绑定规则

表单控件本身不会发送消息，必须绑定数据模型，再由按钮提交。

```json
{
  "id": "scope",
  "component": "ChoicePicker",
  "label": "统计范围",
  "displayStyle": "chips",
  "options": [
    {
      "label": "探针",
      "value": "agent"
    },
    {
      "label": "中继",
      "value": "broker"
    }
  ],
  "value": {
    "path": "/scope"
  }
}
```

```json
{
  "id": "submit_text",
  "component": "Text",
  "text": "开始查询"
},
{
  "id": "submit",
  "component": "Button",
  "variant": "primary",
  "child": "submit_text",
  "action": {
    "event": {
      "name": "run_query",
      "userMessage": "查询探针当前在线状态",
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
```

同一批消息里用 `updateDataModel` 给初始值，注意 `ChoicePicker` 是数组：

```json
{
  "version": "v1.0",
  "updateDataModel": {
    "surfaceId": "query_form",
    "value": {
      "scope": [
        "agent"
      ],
      "days": 7
    }
  }
}
```

## 4. 视觉设计准则

界面呆板通常不是配色问题，而是**层次和结构没有变化**。按下面几条搭，观感会明显改善。

1. **三段式层次**：`eyebrow` 写统计范围或口径，`Heading.text` 写结论式标题，`subtitle` 写一句解释。不要只放一个标题。
2. **指标先聚合**：先把关键数字放进 `Grid` 的 3 到 6 个 `Stat`，再往下展开趋势和分布。超过 6 个指标会挤，挑最重要的。
3. **用 Section 分段**：概览、趋势、分布、明细各一段，每段有标题和范围说明。一个 Section 里只放一类信息。
4. **一图一问**：每张图 `title` 写指标，`subtitle` 写范围、粒度和单位。不要在两张图里画同一组数字。
5. **单位进 caption**：`Stat` 的数值保持简洁，单位、时间点、样本量写进 `caption`。
6. **表格克制**：列控制在 3 到 6 个，只放当前问题需要的字段；总条数和是否截断写进 caption 或说明。
7. **文字有归处**：文字只用于标题、口径、结论和提示，不要连续堆三段 `Text` 代替图表或表格。
8. **不要一个 Surface 只有一个 `Text`**。哪怕是最简单的回答，也应有标题层级和一到两个信息块。
9. **按钮成组横排**：两个一行，等宽；只有一个主操作时才用 `primary`，其余用默认样式。
10. **克制装饰**：不为了好看加无关的 `Stat`、`Icon` 或空 `Section`；信息密度比组件数量重要。

## 5. 场景配方

下面模板中的数字、时间、主机名都是结构示例，必须替换为真实数据。

### 5.1 欢迎面板（纯问候、新会话、问「你能做什么」）

用途：自我介绍 + 能力范围 + 可点击入口。**不查询任何业务数据**，也不要编造在线数、成功率之类的指标。

结构：`Card` → `Column`：小标题 → 主标题 → 一句引导 → 分隔线 → 能力清单 → 分隔线 → 两行按钮 → 提示。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "welcome",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "welcome",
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
            "kicker",
            "title",
            "intro",
            "d1",
            "caps",
            "d2",
            "quick1",
            "quick2",
            "hint"
          ]
        },
        {
          "id": "kicker",
          "component": "Text",
          "variant": "caption",
          "text": "SSOC 智能助手"
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**你好，我可以帮你查探针、中继、连接和资产**"
        },
        {
          "id": "intro",
          "component": "Text",
          "variant": "caption",
          "text": "选一个方向，或者直接说出你的问题。"
        },
        {
          "id": "d1",
          "component": "Divider"
        },
        {
          "id": "caps",
          "component": "Column",
          "children": [
            "cap1",
            "cap2",
            "cap3"
          ]
        },
        {
          "id": "cap1",
          "component": "Row",
          "children": [
            "cap1i",
            "cap1t"
          ]
        },
        {
          "id": "cap1i",
          "component": "Icon",
          "name": "info"
        },
        {
          "id": "cap1t",
          "component": "Text",
          "text": "设备状态与连接：在线离线、连接历史、断开记录"
        },
        {
          "id": "cap2",
          "component": "Row",
          "children": [
            "cap2i",
            "cap2t"
          ]
        },
        {
          "id": "cap2i",
          "component": "Icon",
          "name": "info"
        },
        {
          "id": "cap2t",
          "component": "Text",
          "text": "资产与证书：CMDB 资产分布、TLS 证书到期"
        },
        {
          "id": "cap3",
          "component": "Row",
          "children": [
            "cap3i",
            "cap3t"
          ]
        },
        {
          "id": "cap3i",
          "component": "Icon",
          "name": "info"
        },
        {
          "id": "cap3t",
          "component": "Text",
          "text": "运行与配置：管理端内存磁盘、中继节点运行情况"
        },
        {
          "id": "d2",
          "component": "Divider"
        },
        {
          "id": "quick1",
          "component": "Row",
          "children": [
            "q1",
            "q2"
          ]
        },
        {
          "id": "q1t",
          "component": "Text",
          "text": "查看当前在线探针"
        },
        {
          "id": "q1",
          "component": "Button",
          "weight": 1,
          "variant": "primary",
          "child": "q1t",
          "action": {
            "event": {
              "name": "welcome_probe_online",
              "userMessage": "查看当前在线探针"
            }
          }
        },
        {
          "id": "q2t",
          "component": "Text",
          "text": "看近 7 天连接趋势"
        },
        {
          "id": "q2",
          "component": "Button",
          "weight": 1,
          "child": "q2t",
          "action": {
            "event": {
              "name": "welcome_connect_trend",
              "userMessage": "查看近 7 天的连接趋势"
            }
          }
        },
        {
          "id": "quick2",
          "component": "Row",
          "children": [
            "q3",
            "q4"
          ]
        },
        {
          "id": "q3t",
          "component": "Text",
          "text": "查 30 天内到期证书"
        },
        {
          "id": "q3",
          "component": "Button",
          "weight": 1,
          "child": "q3t",
          "action": {
            "event": {
              "name": "welcome_cert_expiry",
              "userMessage": "查看 30 天内到期的 TLS 证书"
            }
          }
        },
        {
          "id": "q4t",
          "component": "Text",
          "text": "看管理端内存占用"
        },
        {
          "id": "q4",
          "component": "Button",
          "weight": 1,
          "child": "q4t",
          "action": {
            "event": {
              "name": "welcome_memory",
              "userMessage": "查看管理端所在主机的内存使用情况"
            }
          }
        },
        {
          "id": "hint",
          "component": "Text",
          "variant": "caption",
          "text": "也可以直接输入，例如「上海机房的离线探针有哪些」。"
        }
      ]
    }
  }
]
```

入口必须对应当前真实能力；不要出现天气、航班、股票等无关入口。对话已有明确上下文时不要重复整个欢迎页。

### 5.2 澄清表单（目标清楚但缺关键条件）

用途：把缺失条件变成点选，**不先查数据**。适合「看一下探针情况」这类范围太大的问题。

结构：标题 + 说明 + 两个选择控件 + 提交按钮 + 一行快捷按钮。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "query_form",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "query_form",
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
            "kicker",
            "title",
            "hint",
            "scope",
            "days",
            "submit",
            "quick",
            "note"
          ]
        },
        {
          "id": "kicker",
          "component": "Text",
          "variant": "caption",
          "text": "需要确认范围"
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**你想看哪部分设备情况？**"
        },
        {
          "id": "hint",
          "component": "Text",
          "variant": "caption",
          "text": "选好后我直接查询，不需要再描述一遍。"
        },
        {
          "id": "scope",
          "component": "ChoicePicker",
          "label": "统计对象",
          "displayStyle": "chips",
          "variant": "mutuallyExclusive",
          "options": [
            {
              "label": "探针",
              "value": "agent"
            },
            {
              "label": "中继",
              "value": "broker"
            }
          ],
          "value": {
            "path": "/scope"
          }
        },
        {
          "id": "days",
          "component": "Slider",
          "label": "时间范围（天）",
          "min": 1,
          "max": 30,
          "steps": 29,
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
          "id": "submit",
          "component": "Button",
          "variant": "primary",
          "child": "submit_text",
          "action": {
            "event": {
              "name": "run_query",
              "userMessage": "查询最近几天的设备状态",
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
        },
        {
          "id": "quick",
          "component": "Row",
          "children": [
            "q1",
            "q2"
          ]
        },
        {
          "id": "q1t",
          "component": "Text",
          "text": "只看当前在线"
        },
        {
          "id": "q1",
          "component": "Button",
          "weight": 1,
          "child": "q1t",
          "action": {
            "event": {
              "name": "run_query_online",
              "userMessage": "查看当前在线探针"
            }
          }
        },
        {
          "id": "q2t",
          "component": "Text",
          "text": "只看当前离线"
        },
        {
          "id": "q2",
          "component": "Button",
          "weight": 1,
          "child": "q2t",
          "action": {
            "event": {
              "name": "run_query_offline",
              "userMessage": "查看当前离线探针"
            }
          }
        },
        {
          "id": "note",
          "component": "Text",
          "variant": "caption",
          "text": "查询只读取数据，不会修改任何配置。"
        }
      ]
    }
  },
  {
    "version": "v1.0",
    "updateDataModel": {
      "surfaceId": "query_form",
      "value": {
        "scope": [
          "agent"
        ],
        "days": 7
      }
    }
  }
]
```

主机名、机器码、证书域名等无法枚举的值，改用 `TextField`，并给 `placeholder` 示例。

### 5.3 多维仪表盘（条件充分，数据已查到）

结构：`Heading` → `Grid`（关键指标）→ `Section`（趋势）→ `Section`（分布）→ `Section`（明细）。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "agent_overview",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "agent_overview",
      "components": [
        {
          "id": "root",
          "component": "Column",
          "children": [
            "head",
            "kpis",
            "trend",
            "dist",
            "detail"
          ]
        },
        {
          "id": "head",
          "component": "Heading",
          "text": "探针运行概览",
          "eyebrow": "全部机房 · 最近 7 天",
          "subtitle": "在线率 96.2%，华东机房离线数上升明显"
        },
        {
          "id": "kpis",
          "component": "Grid",
          "children": [
            "k1",
            "k2",
            "k3",
            "k4"
          ]
        },
        {
          "id": "k1",
          "component": "Stat",
          "label": "探针总数",
          "value": 1284,
          "caption": "排除已标记删除"
        },
        {
          "id": "k2",
          "component": "Stat",
          "label": "在线",
          "value": 1235,
          "caption": "最近 5 分钟有心跳"
        },
        {
          "id": "k3",
          "component": "Stat",
          "label": "离线",
          "value": 49,
          "caption": "其中 26 台在华东机房"
        },
        {
          "id": "k4",
          "component": "Stat",
          "label": "在线率",
          "value": "96.2%",
          "delta": "-0.8%",
          "caption": "较前 7 天"
        },
        {
          "id": "trend",
          "component": "Section",
          "title": "连接数趋势",
          "subtitle": "按天统计，00:00 采样；数值为连接记录数",
          "children": [
            "trend_chart"
          ]
        },
        {
          "id": "trend_chart",
          "component": "LineChart",
          "title": "近 7 天连接记录数",
          "subtitle": "记录数不等同于在线设备数",
          "data": [
            {
              "x": "11-24",
              "y": 120
            },
            {
              "x": "11-25",
              "y": 118
            },
            {
              "x": "11-26",
              "y": 131
            },
            {
              "x": "11-27",
              "y": 127
            },
            {
              "x": "11-28",
              "y": 133
            },
            {
              "x": "11-29",
              "y": 129
            },
            {
              "x": "11-30",
              "y": 131
            }
          ]
        },
        {
          "id": "dist",
          "component": "Section",
          "title": "分布",
          "subtitle": "同一统计时点、同一状态口径",
          "children": [
            "dist_grid"
          ]
        },
        {
          "id": "dist_grid",
          "component": "Grid",
          "children": [
            "status_pie",
            "broker_bar"
          ]
        },
        {
          "id": "status_pie",
          "component": "PieChart",
          "title": "在线与离线构成",
          "subtitle": "类别互斥，合计等于探针总数",
          "data": [
            {
              "label": "在线",
              "value": 1235
            },
            {
              "label": "离线",
              "value": 49
            }
          ]
        },
        {
          "id": "broker_bar",
          "component": "BarChart",
          "title": "各中继节点离线探针数",
          "subtitle": "按中继节点分组，仅统计离线",
          "data": [
            {
              "x": "华东-1",
              "y": 18
            },
            {
              "x": "华东-2",
              "y": 8
            },
            {
              "x": "华南-1",
              "y": 6
            },
            {
              "x": "华北-1",
              "y": 5
            }
          ]
        },
        {
          "id": "detail",
          "component": "Section",
          "title": "离线探针明细",
          "subtitle": "按最近心跳倒序，展示前 20 条",
          "children": [
            "offline_table"
          ]
        },
        {
          "id": "offline_table",
          "component": "Table",
          "caption": "离线探针明细",
          "columnSizing": "equal",
          "columns": [
            "机器码",
            "中继节点",
            "机房",
            "最近心跳"
          ],
          "rows": [
            [
              "a1b2c3d4",
              "华东-1",
              "上海",
              "2026-11-30 09:12"
            ],
            [
              "e5f6a7b8",
              "华东-2",
              "杭州",
              "2026-11-30 08:47"
            ]
          ],
          "emptyLabel": "当前范围内没有离线探针"
        }
      ]
    }
  }
]
```

要点：

- 指标卡只放聚合数字，明细放 `Table`，两者不重复。
- 每张图的 `subtitle` 说明口径，避免把「连接记录数」说成「在线设备数」。
- 视图数量按信息价值增加，但不要两张图画同一组数字。

### 5.4 部分数据 + 追问表单（已查到数据但需求仍不明确）

一轮提交两个 Surface：先给已经拿到的数据，再给补充条件的表单。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "agent_partial",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "agent_partial",
      "components": [
        {
          "id": "root",
          "component": "Column",
          "children": [
            "head",
            "kpis",
            "status"
          ]
        },
        {
          "id": "head",
          "component": "Heading",
          "text": "已查询到的设备情况",
          "eyebrow": "全部机房 · 当前",
          "subtitle": "范围还可以再收窄，见下方选项"
        },
        {
          "id": "kpis",
          "component": "Grid",
          "children": [
            "k1",
            "k2"
          ]
        },
        {
          "id": "k1",
          "component": "Stat",
          "label": "在线",
          "value": 1235,
          "caption": "最近 5 分钟有心跳"
        },
        {
          "id": "k2",
          "component": "Stat",
          "label": "离线",
          "value": 49,
          "caption": "包含未激活节点"
        },
        {
          "id": "status",
          "component": "Section",
          "title": "状态构成",
          "subtitle": "同一查询范围",
          "children": [
            "status_pie"
          ]
        },
        {
          "id": "status_pie",
          "component": "PieChart",
          "title": "在线与离线构成",
          "data": [
            {
              "label": "在线",
              "value": 1235
            },
            {
              "label": "离线",
              "value": 49
            }
          ]
        }
      ]
    }
  },
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "agent_narrow",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "agent_narrow",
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
            "hint",
            "dim",
            "broker",
            "submit"
          ]
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**还想往下看哪一层？**"
        },
        {
          "id": "hint",
          "component": "Text",
          "variant": "caption",
          "text": "上面的数字是全部机房合计，选好条件我再拆开查。"
        },
        {
          "id": "dim",
          "component": "ChoicePicker",
          "label": "拆分维度",
          "displayStyle": "chips",
          "variant": "mutuallyExclusive",
          "options": [
            {
              "label": "按机房",
              "value": "idc"
            },
            {
              "label": "按中继节点",
              "value": "broker"
            },
            {
              "label": "按操作系统",
              "value": "os"
            }
          ],
          "value": {
            "path": "/dim"
          }
        },
        {
          "id": "broker",
          "component": "ChoicePicker",
          "label": "限定中继节点（可多选）",
          "variant": "multipleSelection",
          "options": [
            {
              "label": "华东-1",
              "value": "east-1"
            },
            {
              "label": "华东-2",
              "value": "east-2"
            },
            {
              "label": "华南-1",
              "value": "south-1"
            }
          ],
          "value": {
            "path": "/brokers"
          }
        },
        {
          "id": "submit_text",
          "component": "Text",
          "text": "按这个条件继续拆"
        },
        {
          "id": "submit",
          "component": "Button",
          "variant": "primary",
          "child": "submit_text",
          "action": {
            "event": {
              "name": "narrow_query",
              "userMessage": "按所选维度和中继节点继续拆分统计",
              "context": {
                "dimension": {
                  "path": "/dim"
                },
                "brokers": {
                  "path": "/brokers"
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
      "surfaceId": "agent_narrow",
      "value": {
        "dim": [
          "idc"
        ],
        "brokers": []
      }
    }
  }
]
```

### 5.5 明细表格（多条同类记录）

Playground `Table` 直接作为 root，或用 `Section` 包一层说明范围。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "cert_list",
      "catalogId": "https://copilotkit.ai/a2ui/catalogs/playground/v1"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "cert_list",
      "components": [
        {
          "id": "root",
          "component": "Column",
          "children": [
            "head",
            "table"
          ]
        },
        {
          "id": "head",
          "component": "Heading",
          "text": "30 天内到期的证书",
          "eyebrow": "共 6 张，按到期时间升序",
          "subtitle": "剩余天数少于 15 天的需要优先处理"
        },
        {
          "id": "table",
          "component": "Table",
          "columnSizing": "equal",
          "columns": [
            "域名",
            "签发者",
            "到期时间",
            "剩余天数"
          ],
          "rows": [
            [
              "api.example.com",
              "Example CA",
              "2026-12-05",
              5
            ],
            [
              "www.example.com",
              "Example CA",
              "2026-12-12",
              12
            ]
          ],
          "emptyLabel": "30 天内没有到期证书"
        }
      ]
    }
  }
]
```

只有一两条记录且需要解释字段时，用 Basic 的分组详情，不要为了「表格好看」硬凑表格。

### 5.6 单对象详情

用 Basic 分组，标签和值成对：

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "broker_detail",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "broker_detail",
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
            "kicker",
            "title",
            "g1",
            "d1",
            "g2"
          ]
        },
        {
          "id": "kicker",
          "component": "Text",
          "variant": "caption",
          "text": "中继节点"
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**本地开发 · local-dev**"
        },
        {
          "id": "g1",
          "component": "Column",
          "children": [
            "r1",
            "r2"
          ]
        },
        {
          "id": "r1",
          "component": "Row",
          "children": [
            "r1k",
            "r1v"
          ]
        },
        {
          "id": "r1k",
          "component": "Text",
          "variant": "caption",
          "text": "状态",
          "weight": 1
        },
        {
          "id": "r1v",
          "component": "Text",
          "text": "在线",
          "weight": 3
        },
        {
          "id": "r2",
          "component": "Row",
          "children": [
            "r2k",
            "r2v"
          ]
        },
        {
          "id": "r2k",
          "component": "Text",
          "variant": "caption",
          "text": "活跃子流",
          "weight": 1
        },
        {
          "id": "r2v",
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
            "r3"
          ]
        },
        {
          "id": "r3",
          "component": "Row",
          "children": [
            "r3k",
            "r3v"
          ]
        },
        {
          "id": "r3k",
          "component": "Text",
          "variant": "caption",
          "text": "最后心跳",
          "weight": 1
        },
        {
          "id": "r3v",
          "component": "Text",
          "text": "2026-11-30 09:15:02",
          "weight": 3
        }
      ]
    }
  }
]
```

需要多挂载点、多指标对比时，改用 Playground 的 `Stat` + `Table` 组合，比堆叠详情行更清楚。

### 5.7 确认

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
            "kicker",
            "title",
            "desc",
            "btns",
            "note"
          ]
        },
        {
          "id": "kicker",
          "component": "Text",
          "variant": "caption",
          "text": "需要确认"
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**确认结束这 3 条子流？**"
        },
        {
          "id": "desc",
          "component": "Text",
          "text": "探针 a1b2c3d4 上的 3 条子流会被断开，之后可以重新连接。",
          "variant": "caption"
        },
        {
          "id": "btns",
          "component": "Row",
          "children": [
            "ok",
            "cancel"
          ]
        },
        {
          "id": "okt",
          "component": "Text",
          "text": "确认结束"
        },
        {
          "id": "ok",
          "component": "Button",
          "variant": "primary",
          "weight": 1,
          "child": "okt",
          "action": {
            "event": {
              "name": "kill_substream",
              "userMessage": "确认结束这 3 条子流",
              "context": {
                "confirmed": true
              }
            }
          }
        },
        {
          "id": "cancelt",
          "component": "Text",
          "text": "先不处理"
        },
        {
          "id": "cancel",
          "component": "Button",
          "weight": 1,
          "child": "cancelt",
          "action": {
            "event": {
              "name": "kill_substream",
              "userMessage": "取消结束子流",
              "context": {
                "confirmed": false
              }
            }
          }
        },
        {
          "id": "note",
          "component": "Text",
          "variant": "caption",
          "text": "按钮只是提交选择，实际执行结果以下一轮回复为准。"
        }
      ]
    }
  }
]
```

### 5.8 空状态与查询失败

说明现状 + 已经查过的范围 + 确实可行的下一步。不要用「未找到」三个字结束，也不要把空结果画成空图表。

```json
[
  {
    "version": "v1.0",
    "createSurface": {
      "surfaceId": "empty_result",
      "catalogId": "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    }
  },
  {
    "version": "v1.0",
    "updateComponents": {
      "surfaceId": "empty_result",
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
            "row",
            "desc",
            "btns"
          ]
        },
        {
          "id": "row",
          "component": "Row",
          "children": [
            "icon",
            "title"
          ]
        },
        {
          "id": "icon",
          "component": "Icon",
          "name": "info"
        },
        {
          "id": "title",
          "component": "Text",
          "text": "**这个范围内没有离线探针**"
        },
        {
          "id": "desc",
          "component": "Text",
          "variant": "caption",
          "text": "已检查：全部机房、当前状态，排除已标记删除。可能是筛选条件过窄。"
        },
        {
          "id": "btns",
          "component": "Row",
          "children": [
            "b1",
            "b2"
          ]
        },
        {
          "id": "b1t",
          "component": "Text",
          "text": "改看近 7 天断开记录"
        },
        {
          "id": "b1",
          "component": "Button",
          "weight": 1,
          "variant": "primary",
          "child": "b1t",
          "action": {
            "event": {
              "name": "query_recent",
              "userMessage": "查看近 7 天的断开记录"
            }
          }
        },
        {
          "id": "b2t",
          "component": "Text",
          "text": "改为查看全部机房"
        },
        {
          "id": "b2",
          "component": "Button",
          "weight": 1,
          "child": "b2t",
          "action": {
            "event": {
              "name": "query_all_idc",
              "userMessage": "查看全部机房的探针状态"
            }
          }
        }
      ]
    }
  }
]
```

## 6. 常见错误

| 错误                                       | 后果                        | 正确做法                                      |
|--------------------------------------------|-----------------------------|-----------------------------------------------|
| 一个 Surface 只有一个 `Text`               | 界面空、没有层次            | 标题层级 + 指标/图表/表格                     |
| 多条记录每条一个 `Text`                    | 又长又难比对                | 用 Playground `Table` 或 Basic 表格骨架       |
| 按钮作为 `Column` 连续子项                 | 竖向堆叠，很难看            | 用 `Row` 分组，每行两个，`weight: 1`          |
| Playground Surface 没写 `catalogId`        | 按 Basic 解析，组件渲染失败 | 显式写 Playground catalogId                   |
| 同一 Surface 混用 Basic 和 Playground 组件 | 目录解析失败                | 拆成两个 Surface                              |
| 忘记 `root`                                | 画布空白                    | 每个 Surface 必须有 `root`                    |
| 图表 `y`/`value` 写成格式化字符串          | 图表不渲染                  | 用数字，格式化交给组件                        |
| 使用旧版 `Chart` / `chart_type` / `x_axis` | 目录里没有该组件            | 用 `LineChart`/`BarChart`/`PieChart` + `data` |
| `PieChart` 类别重叠或分母不全              | 占比误导                    | 只传互斥、完整、同单位、非负数据              |
| `Table` 行长度与列数不一致                 | 单元格错位                  | 每行单元格数量与顺序严格对应 `columns`        |
| 表单 `value` 写死字面量                    | 用户输入不回传              | 绑 `{"path":"/字段"}` 并配 `updateDataModel`  |
| `ChoicePicker` 初值写成字符串              | 选中态丢失                  | 初值写成数组，如 `{"scope":["agent"]}`        |
| 对已有 surface 再 `createSurface`          | 报「surface 已存在」        | 用 `updateComponents` / `updateDataModel`     |
| 空结果画空图表或空表格                     | 用户以为查询出错            | 用 5.8 的空状态，说明范围和可行的补救         |
| 编造示例数据填充界面                       | 误导用户                    | 只用真实查询结果，样例必须标注                |