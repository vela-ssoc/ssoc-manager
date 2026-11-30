import { Activity, ArrowRight, History } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type DeviceStatusAction = "showOffline" | "recentDisconnects"

const numberFormat = new Intl.NumberFormat("zh-CN")

interface DeviceStatusOverviewProps {
  scope: string
  summary?: string
  online: number
  offline: number
  other?: number
  actions?: DeviceStatusAction[]
  onAction: (action: DeviceStatusAction) => void
}

export function DeviceStatusOverview({
  scope,
  summary,
  online,
  offline,
  other,
  actions = [],
  onAction,
}: DeviceStatusOverviewProps) {
  const rows = [
    { label: "在线", count: online, text: "text-emerald-700 dark:text-emerald-400", fill: "bg-emerald-500" },
    { label: "离线", count: offline, text: "text-amber-700 dark:text-amber-400", fill: "bg-amber-500" },
  ]
  if (other !== undefined) {
    rows.push({ label: "其他状态", count: other, text: "text-muted-foreground", fill: "bg-muted-foreground/45" })
  }
  const total = online + offline + (other ?? 0)
  const showOffline = offline > 0 && actions.includes("showOffline")
  const showHistory = actions.includes("recentDisconnects")

  return (
    <section className="a2ui-device-card border-border bg-card text-card-foreground w-full min-w-0 overflow-hidden rounded-md border">
      <header className="a2ui-device-heading bg-muted/30 flex items-start gap-3 border-b px-4 py-4 sm:px-5">
        <span className="bg-muted text-primary grid size-9 shrink-0 place-items-center rounded-md border">
          <Activity aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base leading-tight font-semibold">设备连接概览</h3>
          <p className="text-muted-foreground mt-1 text-xs wrap-break-word">查看范围：{scope}</p>
        </div>
      </header>

      <div className="grid gap-3 px-4 py-3 sm:px-5">
        {summary && <p className="text-sm leading-relaxed wrap-break-word">{summary}</p>}
        <dl className={cn("grid grid-cols-2 gap-2", rows.length === 3 && "sm:grid-cols-3")}>
          {rows.map(({ label, count, text, fill }) => (
            <div key={label} className="a2ui-device-metric bg-muted/35 min-w-0 rounded-md border px-3 py-2.5">
              <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", fill)} />
                {label}
              </dt>
              <dd className={cn("mt-1 text-2xl leading-tight font-semibold break-all tabular-nums", text)}>
                {numberFormat.format(count)}<span className="ml-1 text-xs font-normal">台</span>
              </dd>
            </div>
          ))}
        </dl>
        {total > 0 ? (
          <div className="a2ui-device-distribution bg-muted flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
            {rows.filter(({ count }) => count > 0).map(({ label, count, fill }) => (
              <span key={label} className={fill} style={{ flex: `${count} 1 0%` }} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">这个范围内没有查到设备。</p>
        )}
      </div>

      {(showOffline || showHistory) && (
        <footer className="a2ui-device-actions bg-muted/25 flex flex-wrap gap-2 border-t px-4 py-3 sm:px-5">
          {showOffline && (
            <Button type="button" size="sm" onClick={() => onAction("showOffline")}>
              只看离线设备 <ArrowRight aria-hidden="true" />
            </Button>
          )}
          {showHistory && (
            <Button type="button" size="sm" variant="outline" onClick={() => onAction("recentDisconnects")}>
              <History aria-hidden="true" /> 看近 7 天断开记录
            </Button>
          )}
        </footer>
      )}
    </section>
  )
}
