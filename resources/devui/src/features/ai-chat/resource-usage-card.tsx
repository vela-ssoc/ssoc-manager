import { cn } from "@/lib/utils"

const tones = {
  neutral: { color: "text-primary", label: "" },
  success: { color: "text-green-600 dark:text-green-400", label: "正常" },
  warning: { color: "text-amber-600 dark:text-amber-400", label: "需关注" },
  danger: { color: "text-red-600 dark:text-red-400", label: "超出阈值" },
}

const numberFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 })
const percentFormat = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 1 })

interface ResourceUsageCardProps {
  title: string
  subtitle?: string
  state: "loading" | "ready" | "unavailable"
  tone?: keyof typeof tones
  used?: number
  available?: number
  unit?: string
}

export function ResourceUsageCard({
  title,
  subtitle,
  state,
  tone = "neutral",
  used,
  available,
  unit,
}: ResourceUsageCardProps) {
  const total = (used ?? 0) + (available ?? 0)
  const ready = state === "ready" && used !== undefined && available !== undefined &&
    used >= 0 && available >= 0 && Number.isFinite(total) && total > 0 && Boolean(unit?.trim())
  const percent = ready && used !== undefined ? used / total * 100 : null
  const style = tones[ready ? tone : "neutral"]

  return (
    <section className="a2ui-usage-card border-border bg-card text-card-foreground w-full min-w-0 overflow-hidden rounded-md border">
      <header className="a2ui-usage-heading bg-muted/25 flex items-start justify-between gap-4 border-b px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold break-words">{title}</h3>
          {subtitle && <p className="text-muted-foreground mt-1 text-xs leading-relaxed break-words">{subtitle}</p>}
        </div>
        {style.label && (
          <span className={cn("bg-background shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium", style.color)}>
            {style.label}
          </span>
        )}
      </header>

      <div className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[8rem_1fr] sm:px-5">
        <div className="a2ui-usage-chart relative mx-auto size-28 sm:size-32">
          <svg aria-hidden="true" viewBox="0 0 112 112" className="size-full -rotate-90">
            <circle cx="56" cy="56" r="47" fill="none" strokeWidth="8" className="stroke-muted" />
            {percent !== null && (
              <circle cx="56" cy="56" r="47" fill="none" strokeWidth="8" stroke="currentColor"
                pathLength="100" strokeDasharray={`${percent} 100`}
                className={cn("a2ui-usage-arc transition-[stroke-dasharray,color] duration-500 motion-reduce:transition-none", style.color)} />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
            {percent === null ? (
              <span className="text-muted-foreground text-2xl">—</span>
            ) : (
              <span className={cn("a2ui-usage-percent text-2xl font-semibold tracking-tight tabular-nums", style.color)}>
                {percentFormat.format(percent)}%
              </span>
            )}
            <span className="text-muted-foreground text-xs">使用率</span>
          </div>
        </div>

        {ready && used !== undefined && available !== undefined ? (
          <dl className="a2ui-usage-details grid grid-cols-2 gap-2 text-xs sm:grid-cols-1">
            {([
              ["已用", used, style.color],
              ["可用", available, "text-muted-foreground"],
              ["总容量", total, "text-muted-foreground"],
            ] as const).map(([label, value, color]) => (
              <div key={label} className="bg-muted/45 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-md px-3 py-2">
                <dt className={color}>{label}</dt>
                <dd className="font-medium tabular-nums">{numberFormat.format(value)} {unit}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p role="status" className="text-muted-foreground bg-muted/45 rounded-md px-3 py-2.5 text-sm">
            {state === "loading" ? "等待容量数据" : "暂无可用容量数据"}
          </p>
        )}
      </div>
    </section>
  )
}
