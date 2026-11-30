import { useId, useState } from "react"
import type { CSSProperties } from "react"

export interface ChartSeries {
  name: string
  data: number[]
}

export interface ChartViewProps {
  chartType: "line" | "bar" | "pie" | "metric_card"
  title: string
  xAxis?: string[]
  series: ChartSeries[]
  summary?: string
}

interface ChartHover {
  index: number
  x: number
  y: number
  title: string
  rows: { name: string; value: number; color: string }[]
}

const PALETTE = [
  "#8b5cf6",
  "#06b6d4",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#3b82f6",
]

const WIDTH = 720
const HEIGHT = 240

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return "—"
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(
    value
  )
}

function niceMax(value: number) {
  if (!Number.isFinite(value) || value <= 0) return 1
  const base = Math.pow(10, Math.floor(Math.log10(value)))
  const digit = value / base
  const nice = digit <= 1 ? 1 : digit <= 2 ? 2 : digit <= 5 ? 5 : 10
  return nice * base
}

function niceBounds(values: number[], targetTicks = 4) {
  const finite = values.filter(Number.isFinite)
  if (finite.length === 0) return { min: 0, max: 1, ticks: 1 }
  const rawMin = Math.min(...finite)
  const rawMax = Math.max(...finite)
  if (rawMax <= 0) return { min: rawMin, max: 0, ticks: 1 }
  const span = rawMax - rawMin || Math.abs(rawMax) || 1
  const step = niceMax(span / targetTicks)
  const pad = step * 0.5
  const min =
    rawMin > 0 ? Math.max(0, Math.floor((rawMin - pad) / step) * step) : rawMin
  let max = Math.ceil((rawMax + pad) / step) * step
  if (max <= min) max = min + step
  const ticks = Math.max(1, Math.round((max - min) / step))
  return { min, max, ticks }
}

function hasData(series: ChartSeries[]) {
  return series.some((item) => item.data.some((value) => Number.isFinite(value)))
}

function rowsAt(series: ChartSeries[], index: number) {
  return series.flatMap((item, itemIndex) => {
    const value = item.data[index]
    return Number.isFinite(value) ? [{ name: item.name, value, color: PALETTE[itemIndex % PALETTE.length] }] : []
  })
}

export function ChartView({
  chartType,
  title,
  xAxis = [],
  series,
  summary,
}: ChartViewProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")

  return (
    <div className="a2ui-chart">
      <div className="a2ui-chart-header">
        <div className="min-w-0">
          <div className="a2ui-chart-title">{title}</div>
          {summary && <p className="a2ui-chart-summary">{summary}</p>}
        </div>
        {chartType !== "metric_card" && series.length > 1 && (
          <Legend series={series} />
        )}
      </div>

      <div className="a2ui-chart-canvas">
        {hasData(series) ? (
          chartType === "metric_card" ? (
            <MetricCards series={series} />
          ) : chartType === "pie" ? (
            <PieChart uid={uid} xAxis={xAxis} series={series} />
          ) : chartType === "bar" ? (
            <BarChart xAxis={xAxis} series={series} />
          ) : (
            <LineChart uid={uid} xAxis={xAxis} series={series} />
          )
        ) : (
          <div className="a2ui-chart-empty">暂无数据</div>
        )}
      </div>
    </div>
  )
}

function Legend({ series }: { series: ChartSeries[] }) {
  return (
    <div className="a2ui-chart-legend">
      {series.map((item, index) => {
        const color = PALETTE[index % PALETTE.length]
        return (
          <span key={item.name} className="a2ui-chart-legend-item">
            <span
              className="a2ui-chart-legend-dot"
              style={{ background: color, boxShadow: `0 0 0 3px ${color}1f` }}
            />
            {item.name}
          </span>
        )
      })}
    </div>
  )
}

function ChartTooltip({
  hover,
  width,
  height,
}: {
  hover: ChartHover
  width: number
  height: number
}) {
  const margin = Math.min(40, (70 / width) * 100)
  const left = clamp((hover.x / width) * 100, margin, 100 - margin)
  const below = hover.y < height * 0.35

  return (
    <div
      className="a2ui-chart-tooltip"
      style={{
        left: `${left}%`,
        top: `${(hover.y / height) * 100}%`,
        transform: below
          ? "translate(-50%, 10px)"
          : "translate(-50%, calc(-100% - 10px))",
      }}
    >
      <div className="a2ui-chart-tooltip-title">{hover.title}</div>
      <div className="grid gap-1.5">
        {hover.rows.map((row) => (
          <div key={row.name} className="a2ui-chart-tooltip-row">
            <span
              className="a2ui-chart-legend-dot"
              style={{ background: row.color }}
            />
            <span className="a2ui-chart-tooltip-label">{row.name}</span>
            <span className="a2ui-chart-tooltip-value">
              {formatNumber(row.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function LineChart({
  uid,
  xAxis,
  series,
}: {
  uid: string
  xAxis: string[]
  series: ChartSeries[]
}) {
  const [hover, setHover] = useState<ChartHover | null>(null)
  const padding = { left: 38, right: 10, top: 10, bottom: 26 }
  const innerW = WIDTH - padding.left - padding.right
  const innerH = HEIGHT - padding.top - padding.bottom
  const count = Math.max(...series.map((item) => item.data.length), 1)
  const { min, max, ticks } = niceBounds(
    series.flatMap((item) => item.data.filter(Number.isFinite))
  )
  const range = max - min || 1
  const xAt = (index: number) =>
    count <= 1
      ? padding.left + innerW / 2
      : padding.left + (index / (count - 1)) * innerW
  const yAt = (value: number) =>
    padding.top + innerH - ((value - min) / range) * innerH
  const labelStep = Math.ceil(xAxis.length / 7)

  const handleMove = (
    clientX: number,
    rect: DOMRect
  ) => {
    const px = ((clientX - rect.left) / rect.width) * WIDTH
    const ratio = count <= 1 ? 0 : (px - padding.left) / innerW
    const index = clamp(Math.round(ratio * (count - 1)), 0, count - 1)
    setHover((prev) => {
      if (prev?.index === index) return prev
      const rows = rowsAt(series, index)
      if (!rows.length) return null
      const top = Math.min(...rows.map((row) => yAt(row.value)))
      return {
        index,
        x: xAt(index),
        y: top,
        title: xAxis[index] ?? `#${index + 1}`,
        rows,
      }
    })
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="a2ui-chart-svg cursor-crosshair"
        role="img"
        aria-label={series.map((item) => item.name).join("、")}
        onMouseMove={(event) =>
          handleMove(
            event.clientX,
            event.currentTarget.getBoundingClientRect()
          )
        }
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          {series.map((_, index) => (
            <linearGradient
              key={`${uid}-area-${index}`}
              id={`${uid}-area-${index}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="0%"
                stopColor={PALETTE[index % PALETTE.length]}
                stopOpacity={0.32}
              />
              <stop
                offset="100%"
                stopColor={PALETTE[index % PALETTE.length]}
                stopOpacity={0}
              />
            </linearGradient>
          ))}
        </defs>

        {Array.from({ length: ticks + 1 }, (_, index) => {
          const value = min + ((max - min) / ticks) * index
          const y = yAt(value)
          return (
            <g key={index}>
              <line
                x1={padding.left}
                x2={WIDTH - padding.right}
                y1={y}
                y2={y}
                className={
                  index === 0 ? "a2ui-chart-baseline" : "a2ui-chart-grid"
                }
              />
              <text
                x={padding.left - 8}
                y={y + 3}
                textAnchor="end"
                className="a2ui-chart-axis"
              >
                {formatNumber(value)}
              </text>
            </g>
          )
        })}

        {xAxis.map((label, index) => {
          if (index % labelStep !== 0) return null
          return (
            <text
              key={`${label}-${index}`}
              x={xAt(index)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="a2ui-chart-axis"
            >
              {label}
            </text>
          )
        })}

        {hover && (
          <line
            x1={hover.x}
            x2={hover.x}
            y1={padding.top}
            y2={padding.top + innerH}
            className="a2ui-chart-crosshair"
            pointerEvents="none"
          />
        )}

        {series.map((item, index) => {
          const color = PALETTE[index % PALETTE.length]
          const segments: { x: number; y: number }[][] = [[]]
          item.data.forEach((value, i) => {
            const current = segments[segments.length - 1]
            if (Number.isFinite(value)) current.push({ x: xAt(i), y: yAt(value) })
            else if (current.length) segments.push([])
          })
          const points = segments[0]
          const path = segments.map(smoothPath).join(" ").trim()
          if (!path) return null
          const first = points[0]
          const last = points[points.length - 1]
          const area =
            series.length === 1 && segments.length === 1 && points.length > 1
              ? `${path} L ${last.x} ${padding.top + innerH} L ${first.x} ${padding.top + innerH} Z`
              : ""

          return (
            <g key={item.name}>
              {area && (
                <path
                  d={area}
                  fill={`url(#${uid}-area-${index})`}
                  stroke="none"
                />
              )}
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {segments.map((part, i) => part.length === 1 && (
                <circle key={i} cx={part[0].x} cy={part[0].y} r={3} fill={color} />
              ))}
            </g>
          )
        })}

        {hover &&
          series.map((item, index) => Number.isFinite(item.data[hover.index]) && (
            <circle
              key={item.name}
              cx={xAt(hover.index)}
              cy={yAt(item.data[hover.index])}
              r={4}
              fill={PALETTE[index % PALETTE.length]}
              stroke="var(--card)"
              strokeWidth={2.5}
              pointerEvents="none"
            />
          ))}
      </svg>
      {hover && <ChartTooltip hover={hover} width={WIDTH} height={HEIGHT} />}
    </div>
  )
}

function smoothPath(points: { x: number; y: number }[]) {
  if (points.length === 0) return ""
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y}`
  }

  let path = `M ${points[0].x} ${points[0].y}`
  for (let index = 0; index < points.length - 1; index++) {
    const p0 = points[index - 1] ?? points[index]
    const p1 = points[index]
    const p2 = points[index + 1]
    const p3 = points[index + 2] ?? p2
    const tension = 0.16
    const lowY = Math.min(p1.y, p2.y)
    const highY = Math.max(p1.y, p2.y)
    const c1x = p1.x + (p2.x - p0.x) * tension
    const c1y = clamp(p1.y + (p2.y - p0.y) * tension, lowY, highY)
    const c2x = p2.x - (p3.x - p1.x) * tension
    const c2y = clamp(p2.y - (p3.y - p1.y) * tension, lowY, highY)
    path += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`
  }

  return path
}

function barPath(x: number, y: number, width: number, height: number) {
  return `M ${x} ${y + height} L ${x} ${y} L ${x + width} ${y} L ${x + width} ${y + height} Z`
}

function BarChart({
  xAxis,
  series,
}: {
  xAxis: string[]
  series: ChartSeries[]
}) {
  const [hover, setHover] = useState<ChartHover | null>(null)
  const padding = { left: 38, right: 10, top: 10, bottom: 26 }
  const innerW = WIDTH - padding.left - padding.right
  const innerH = HEIGHT - padding.top - padding.bottom
  const count = Math.max(
    xAxis.length,
    ...series.map((item) => item.data.length),
    1
  )
  const { min, max, ticks } = niceBounds([0, ...series.flatMap((item) => item.data)])
  const groupWidth = innerW / count
  const barWidth = Math.max(4, (groupWidth * 0.55) / Math.max(series.length, 1))
  const yAt = (value: number) =>
    padding.top + innerH - ((value - min) / (max - min || 1)) * innerH
  const labelStep = Math.ceil(xAxis.length / 8)

  const showGroup = (index: number) => {
    const rows = rowsAt(series, index)
    if (!rows.length) return setHover(null)
    const top = Math.min(...rows.map((row) => yAt(row.value)))
    setHover({
      index,
      x: padding.left + groupWidth * (index + 0.5),
      y: top,
      title: xAxis[index] ?? `#${index + 1}`,
      rows,
    })
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="a2ui-chart-svg font-sans"
        role="img"
        aria-label={series.map((item) => item.name).join("、")}
      >
        {Array.from({ length: ticks + 1 }, (_, index) => {
          const value = min + ((max - min) / ticks) * index
          const y = yAt(value)
          return (
            <g key={index}>
              <line
                x1={padding.left}
                x2={WIDTH - padding.right}
                y1={y}
                y2={y}
                className={
                  index === 0 ? "a2ui-chart-baseline" : "a2ui-chart-grid"
                }
              />
              <text
                x={padding.left - 8}
                y={y + 3}
                textAnchor="end"
                className="a2ui-chart-axis"
              >
                {formatNumber(value)}
              </text>
            </g>
          )
        })}

        {xAxis.map((label, index) => {
          if (index % labelStep !== 0) return null
          return (
            <text
              key={`${label}-${index}`}
              x={padding.left + groupWidth * (index + 0.5)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="a2ui-chart-axis"
            >
              {label}
            </text>
          )
        })}

        {hover && (
          <rect
            x={padding.left + groupWidth * hover.index + 2}
            y={padding.top - 4}
            width={Math.max(0, groupWidth - 4)}
            height={innerH + 4}
            rx={0}
            className="a2ui-chart-hover-band"
            pointerEvents="none"
          />
        )}

        {series.map((item, seriesIndex) =>
          item.data.map((value, index) => {
            if (!Number.isFinite(value) || value === 0) return null
            const baseline = yAt(0)
            const height = Math.max(2, Math.abs(baseline - yAt(value)))
            const offset =
              (groupWidth - barWidth * series.length) / 2 +
              barWidth * seriesIndex
            return (
              <path
                key={`${item.name}-${index}`}
                d={barPath(
                  padding.left + groupWidth * index + offset,
                  value < 0 ? baseline : baseline - height,
                  barWidth,
                  height
                )}
                fill={PALETTE[seriesIndex % PALETTE.length]}
                className="a2ui-chart-bar"
                opacity={
                  hover === null || hover.index === index ? 1 : 0.4
                }
              />
            )
          })
        )}

        {Array.from({ length: count }, (_, index) => (
          <rect
            key={index}
            x={padding.left + groupWidth * index}
            y={padding.top}
            width={groupWidth}
            height={innerH}
            fill="transparent"
            className="cursor-pointer"
            onMouseEnter={() => showGroup(index)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
      {hover && <ChartTooltip hover={hover} width={WIDTH} height={HEIGHT} />}
    </div>
  )
}

function PieChart({
  uid,
  xAxis,
  series,
}: {
  uid: string
  xAxis: string[]
  series: ChartSeries[]
}) {
  const [hover, setHover] = useState<ChartHover | null>(null)
  const first = series[0]
  const values = first.data.map((value) => Math.max(0, value))
  const total = values.reduce((sum, value) => sum + value, 0)
  const cx = 110
  const cy = 110
  const outer = 86
  const inner = 56

  const startAngle = (index: number) => {
    if (total <= 0) return -Math.PI / 2
    const ratio =
      values.slice(0, index).reduce((sum, value) => sum + value, 0) / total
    return -Math.PI / 2 + ratio * Math.PI * 2
  }

  const arcs = values.map((value, index) => {
    const start = startAngle(index)
    const sweep = total > 0 ? (value / total) * Math.PI * 2 : 0
    const end = start + sweep
    if (sweep >= Math.PI * 2 - 1e-6) {
      return { index, full: true, path: "" }
    }
    const large = sweep > Math.PI ? 1 : 0
    const x1 = cx + outer * Math.cos(start)
    const y1 = cy + outer * Math.sin(start)
    const x2 = cx + outer * Math.cos(end)
    const y2 = cy + outer * Math.sin(end)
    const x3 = cx + inner * Math.cos(end)
    const y3 = cy + inner * Math.sin(end)
    const x4 = cx + inner * Math.cos(start)
    const y4 = cy + inner * Math.sin(start)
    const path =
      `M ${x1} ${y1} A ${outer} ${outer} 0 ${large} 1 ${x2} ${y2} ` +
      `L ${x3} ${y3} A ${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`
    return { index, full: false, path }
  })

  const showSlice = (index: number) => {
    const value = values[index] ?? 0
    const percent = total > 0 ? (value / total) * 100 : 0
    const start = startAngle(index)
    const sweep = total > 0 ? (value / total) * Math.PI * 2 : 0
    const middle = start + sweep / 2
    const radius = (outer + inner) / 2
    setHover({
      index,
      x: cx + radius * Math.cos(middle),
      y: cy + radius * Math.sin(middle),
      title: xAxis[index] ?? `${index + 1}`,
      rows: [
        {
          name: `${first.name} · ${percent.toFixed(1)}%`,
          value,
          color: PALETTE[index % PALETTE.length],
        },
      ],
    })
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
      <div className="relative shrink-0">
        <svg
          viewBox="0 0 220 220"
          className="a2ui-chart-pie-svg"
          role="img"
          aria-label={first.name}
        >
          <defs>
            <filter
              id={`${uid}-pie-shadow`}
              x="-20%"
              y="-20%"
              width="140%"
              height="140%"
            >
              <feDropShadow
                dx="0"
                dy="2"
                stdDeviation="3"
                floodColor="#000"
                floodOpacity="0.12"
              />
            </filter>
          </defs>
          <g filter={`url(#${uid}-pie-shadow)`}>
            {arcs.map((arc) => {
              const color = PALETTE[arc.index % PALETTE.length]
              const active = hover === null || hover.index === arc.index
              if (arc.full) {
                return (
                  <circle
                    key={arc.index}
                    cx={cx}
                    cy={cy}
                    r={(outer + inner) / 2}
                    fill="none"
                    stroke={color}
                    strokeWidth={outer - inner}
                    className="cursor-pointer transition-opacity"
                    opacity={active ? 1 : 0.45}
                    onMouseEnter={() => showSlice(arc.index)}
                    onMouseLeave={() => setHover(null)}
                  />
                )
              }
              return (
                <path
                  key={arc.index}
                  d={arc.path}
                  fill={color}
                  stroke="var(--card)"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  className="cursor-pointer transition-opacity"
                  opacity={active ? 1 : 0.45}
                  onMouseEnter={() => showSlice(arc.index)}
                  onMouseLeave={() => setHover(null)}
                />
              )
            })}
          </g>
          <text
            x={cx}
            y={cy - 2}
            textAnchor="middle"
            className="a2ui-chart-total"
            pointerEvents="none"
          >
            {formatNumber(total)}
          </text>
          <text
            x={cx}
            y={cy + 16}
            textAnchor="middle"
            className="a2ui-chart-total-label"
            pointerEvents="none"
          >
            总计
          </text>
        </svg>
        {hover && (
          <ChartTooltip hover={hover} width={220} height={220} />
        )}
      </div>

      <div className="a2ui-chart-pie-legend">
        {values.map((value, index) => {
          const color = PALETTE[index % PALETTE.length]
          const percent = total > 0 ? (value / total) * 100 : 0
          const active = hover === null || hover.index === index
          return (
            <div
              key={`${xAxis[index] ?? index}`}
              className="a2ui-chart-pie-row"
              onMouseEnter={() => showSlice(index)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="a2ui-chart-pie-line">
                <span
                  className="a2ui-chart-legend-dot transition-opacity"
                  style={{ background: color, opacity: active ? 1 : 0.45 }}
                />
                <span
                  className="a2ui-chart-pie-name transition-opacity"
                  style={{ opacity: active ? 1 : 0.6 }}
                >
                  {xAxis[index] ?? `${index + 1}`}
                </span>
                <span className="a2ui-chart-pie-value">
                  {formatNumber(value)}
                </span>
                <span className="a2ui-chart-pie-percent">
                  {percent.toFixed(1)}%
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MetricCards({ series }: { series: ChartSeries[] }) {
  const columns =
    series.length >= 3
      ? "sm:grid-cols-3"
      : series.length === 2
        ? "sm:grid-cols-2"
        : ""

  return (
    <div className={`grid gap-2.5 ${columns}`}>
      {series.map((item, index) => {
        const color = PALETTE[index % PALETTE.length]
        const value = item.data[item.data.length - 1]
        return (
          <div
            key={item.name}
            className="a2ui-metric"
            style={{ "--a2ui-metric-color": color } as CSSProperties}
          >
            <div className="a2ui-metric-label">
              <span className="a2ui-metric-label-dot" />
              {item.name}
            </div>
            <span className="a2ui-metric-value">
              {Number.isFinite(value) ? formatNumber(value) : "—"}
            </span>
          </div>
        )
      })}
    </div>
  )
}
