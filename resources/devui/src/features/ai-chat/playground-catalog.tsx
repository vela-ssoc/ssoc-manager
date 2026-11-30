import { createComponentImplementation } from "@a2ui/react"
import type { ReactCatalogComponent } from "@a2ui/react"
import { Catalog } from "@a2ui/web_core"
import { ChildListSchema } from "@a2ui/web_core/v1_0"
import { z } from "zod3"
import { Fragment, type ReactNode } from "react"

import { ChartView } from "./chart-view"
import { DeviceStatusOverview } from "./device-status-overview"
import { ResourceUsageCard } from "./resource-usage-card"

type BuildChild = (id: string, basePath?: string) => ReactNode

function renderChildren(children: unknown, buildChild: BuildChild) {
  if (!Array.isArray(children)) return null

  return children.map((child: unknown, index: number) => {
    if (typeof child === "string") {
      return <Fragment key={`${child}:${index}`}>{buildChild(child)}</Fragment>
    }
    if (!child || typeof child !== "object" || !("id" in child) || typeof child.id !== "string") {
      return null
    }

    const basePath = "basePath" in child && typeof child.basePath === "string"
      ? child.basePath
      : undefined
    return (
      <Fragment key={`${child.id}:${basePath ?? index}`}>
        {buildChild(child.id, basePath)}
      </Fragment>
    )
  })
}

const Column = createComponentImplementation({
  name: "Column",
  schema: z.object({ children: ChildListSchema }),
}, ({ props, buildChild }) => (
  <div className="flex min-w-0 flex-col gap-3">
    {renderChildren(props.children, buildChild)}
  </div>
))

const Grid = createComponentImplementation({
  name: "Grid",
  schema: z.object({ children: ChildListSchema }),
}, ({ props, buildChild }) => (
  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">
    {renderChildren(props.children, buildChild)}
  </div>
))

const Section = createComponentImplementation({
  name: "Section",
  schema: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    children: ChildListSchema,
  }),
}, ({ props, buildChild }) => (
  <section className="min-w-0 space-y-2">
    <header className="space-y-0.5">
      <h2 className="text-sm font-semibold">{props.title}</h2>
      {props.subtitle && <p className="text-muted-foreground text-xs">{props.subtitle}</p>}
    </header>
    <div className="min-w-0 space-y-3">
      {renderChildren(props.children, buildChild)}
    </div>
  </section>
))

const Heading = createComponentImplementation({
  name: "Heading",
  schema: z.object({
    text: z.string(), eyebrow: z.string().optional(), subtitle: z.string().optional(),
    level: z.enum(["1", "2", "3"]).optional(),
  }),
}, ({ props }) => {
  const Tag = props.level === "1" ? "h1" : props.level === "3" ? "h3" : "h2"
  return <div>
    {props.eyebrow && <p className="text-muted-foreground text-xs">{props.eyebrow}</p>}
    <Tag className="text-lg font-semibold">{props.text}</Tag>
    {props.subtitle && <p className="text-muted-foreground text-sm">{props.subtitle}</p>}
  </div>
})

const Stat = createComponentImplementation({
  name: "Stat",
  schema: z.object({
    label: z.string(), value: z.union([z.string(), z.number()]),
    delta: z.string().optional(), caption: z.string().optional(),
  }),
}, ({ props }) => <div className="a2ui-metric">
  <div className="a2ui-metric-label">{props.label}</div>
  <div className="a2ui-metric-value">{props.value}</div>
  {props.delta && <p className="text-muted-foreground text-xs">{props.delta}</p>}
  {props.caption && <p className="text-muted-foreground text-xs">{props.caption}</p>}
</div>)

const Progress = createComponentImplementation({
  name: "Progress",
  schema: z.object({ value: z.number(), label: z.string().optional(), caption: z.string().optional() }),
}, ({ props }) => {
  const value = Math.min(100, Math.max(0, props.value))
  return <div className="grid gap-1 text-sm">
    <div className="flex justify-between gap-3"><span>{props.label}</span><span>{value}%</span></div>
    <progress aria-label={props.label || "进度"} value={value} max={100} className="accent-primary w-full" />
    {props.caption && <p className="text-muted-foreground text-xs">{props.caption}</p>}
  </div>
})

const chartTitle = { title: z.string().optional(), subtitle: z.string().optional() }
const point = z.object({ x: z.union([z.string(), z.number()]), y: z.number(), series: z.string().optional() })

function xyChart(name: "LineChart" | "BarChart", chartType: "line" | "bar") {
  return createComponentImplementation({
    name,
    schema: z.object({ ...chartTitle, data: z.array(point) }),
  }, ({ props }) => {
    const labels = new Set<string | number>()
    const groups = new Map<string, Map<string | number, number>>()
    for (const { x, y, series } of props.data) {
      labels.add(x)
      const key = series || "数值"
      const values = groups.get(key) ?? new Map<string | number, number>()
      values.set(x, y)
      groups.set(key, values)
    }
    const x = [...labels]
    const series = Array.from(groups, ([name, values]) => ({
      name, data: x.map((label) => values.get(label) ?? Number.NaN),
    }))
    return <ChartView chartType={chartType} title={props.title || (chartType === "line" ? "趋势" : "对比")}
      summary={props.subtitle} xAxis={x.map(String)} series={series} />
  })
}

const PieChart = createComponentImplementation({
  name: "PieChart",
  schema: z.object({ ...chartTitle, data: z.array(z.object({ label: z.string(), value: z.number() })) }),
}, ({ props }) => <ChartView chartType="pie" title={props.title || "分布"} summary={props.subtitle}
  xAxis={props.data.map((entry) => entry.label)}
  series={[{ name: props.title || "数值", data: props.data.map((entry) => entry.value) }]} />)

const tableColumn = z.union([
  z.string(),
  z.object({ label: z.string(), align: z.enum(["start", "center", "end"]).optional() }),
])
const tableCell = z.union([z.string(), z.number(), z.boolean(), z.null()])

const Table = createComponentImplementation({
  name: "Table",
  schema: z.object({
    columns: z.array(tableColumn).min(1),
    rows: z.array(z.array(tableCell)),
    caption: z.string().optional(),
    columnSizing: z.enum(["auto", "equal"]).optional(),
    dividers: z.boolean().optional(),
    stickyHeader: z.boolean().optional(),
    emptyLabel: z.string().optional(),
  }),
}, ({ props }) => {
  const columns = props.columns.map((column, index) => ({
    key: String(index),
    label: typeof column === "string" ? column : column.label,
    align: typeof column === "string" ? "start" : column.align ?? "start",
  }))
  const dividers = props.dividers !== false
  const alignClass = (align: "start" | "center" | "end") =>
    align === "center" ? "text-center" : align === "end" ? "text-right" : "text-left"
  const displayCell = (value: string | number | boolean | null | undefined) => {
    if (value === null || value === undefined) return "—"
    if (typeof value === "boolean") return value ? "是" : "否"
    if (typeof value === "number") {
      return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value)
    }
    return value
  }

  return (
    <div className="min-w-0 w-full overflow-x-auto rounded-md border border-border">
      <table
        aria-label={props.caption || "数据表格"}
        className={`w-full text-xs ${props.columnSizing === "equal" ? "table-fixed" : "table-auto"}`}
      >
        {props.caption && <caption className="sr-only">{props.caption}</caption>}
        <thead className={props.stickyHeader ? "sticky top-0 z-10 bg-muted" : "bg-muted/60"}>
          <tr className={dividers ? "border-b border-border" : ""}>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-3 py-2 font-medium text-muted-foreground ${alignClass(column.align)}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={dividers ? "divide-y divide-border" : ""}>
          {props.rows.length ? props.rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="hover:bg-muted/40">
              {columns.map((column, columnIndex) => (
                <td
                  key={column.key}
                  className={`px-3 py-2 align-middle ${alignClass(column.align)}`}
                >
                  <span className="block max-w-72 truncate">
                    {displayCell(row[columnIndex])}
                  </span>
                </td>
              ))}
            </tr>
          )) : (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-muted-foreground">
                {props.emptyLabel || "暂无数据"}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
})

const ResourceUsage = createComponentImplementation({
  name: "ResourceUsageCard",
  schema: z.object({
    title: z.string().min(1),
    subtitle: z.string().optional(),
    state: z.enum(["loading", "ready", "unavailable"]),
    used: z.number().finite().nonnegative().optional(),
    available: z.number().finite().nonnegative().optional(),
    unit: z.string().min(1).optional(),
    tone: z.enum(["neutral", "success", "warning", "danger"]).optional(),
  }),
}, ({ props }) => <ResourceUsageCard {...props} />)

const deviceCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const DeviceStatus = createComponentImplementation({
  name: "DeviceStatusOverview",
  schema: z.object({
    scope: z.string().trim().min(1),
    summary: z.string().optional(),
    online: deviceCount,
    offline: deviceCount,
    other: deviceCount.optional(),
    actions: z.array(z.enum(["showOffline", "recentDisconnects"])).max(2).optional(),
  }),
}, ({ props, context }) => (
  <DeviceStatusOverview
    {...props}
    onAction={(action) => {
      const offline = action === "showOffline"
      void context.dispatchAction({
        event: {
          name: offline ? "device_status_show_offline" : "device_status_recent_disconnects",
          userMessage: offline ? "查看离线设备" : "查看近 7 天断开记录",
          context: offline
            ? { 查看范围: props.scope, 状态: "离线" }
            : { 查看范围: props.scope, 时间范围: "近 7 天" },
        },
      })
    }}
  />
))

export const playgroundCatalog = new Catalog<ReactCatalogComponent>(
  "https://copilotkit.ai/a2ui/catalogs/playground/v1",
  "1.0",
  [Column, Grid, Section, Heading, Stat, Progress, xyChart("LineChart", "line"), xyChart("BarChart", "bar"), PieChart, Table, ResourceUsage, DeviceStatus],
  []
)
