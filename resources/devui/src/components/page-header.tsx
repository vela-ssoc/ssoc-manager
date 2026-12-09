import type { ReactNode } from "react"
import { ArrowLeft, type LucideIcon } from "lucide-react"

import { InfoTooltip } from "@/components/info-tooltip"
import { TooltipHint } from "@/components/tooltip-hint"
import { cn } from "@/lib/utils"

export type PageStatus = "enabled" | "disabled" | "empty"

const STATUS_LABEL: Record<PageStatus, string> = {
  enabled: "已启用",
  disabled: "已停用",
  empty: "未配置",
}

const STATUS_TILE: Record<PageStatus, string> = {
  enabled: "border-primary/30 bg-primary/5 text-primary",
  empty: "text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/5",
  disabled: "bg-muted/40 text-muted-foreground",
}

const STATUS_DOT: Record<PageStatus, string> = {
  enabled: "bg-green-500",
  empty: "bg-amber-500",
  disabled: "bg-muted-foreground/50",
}

export function StatusDot({ state }: { state: PageStatus }) {
  const label = STATUS_LABEL[state]
  return (
    <TooltipHint content={label}>
      <span
        role="img"
        aria-label={label}
        className={cn("inline-flex size-1.5 shrink-0 rounded-full", STATUS_DOT[state])}
      />
    </TooltipHint>
  )
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  disabled,
  dense = false,
  onBlockedClick,
}: {
  items: Array<{ value: T; label: string; icon?: LucideIcon; disabled?: boolean }>
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  dense?: boolean
  onBlockedClick?: (value: T) => void
}) {
  return (
    <div className="bg-muted/60 inline-flex shrink-0 items-center gap-0.5 rounded-md p-0.5">
      {items.map((item) => {
        const Icon = item.icon
        const selected = value === item.value
        const blocked = Boolean(disabled || item.disabled)
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={selected}
            aria-disabled={blocked || undefined}
            disabled={blocked && !onBlockedClick}
            className={cn(
              "inline-flex items-center rounded whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              dense ? "gap-1 px-1.5 py-1 text-[11px]" : "gap-1.5 px-2.5 py-1 text-xs",
              selected
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
              blocked && "cursor-not-allowed opacity-50 hover:text-muted-foreground"
            )}
            onClick={() => {
              if (blocked) {
                onBlockedClick?.(item.value)
                return
              }
              onChange(item.value)
            }}
          >
            {Icon && <Icon className={dense ? "size-3" : "size-3.5"} />}
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

export function PageHeader({
  icon: Icon,
  title,
  status,
  meta,
  info,
  tabs,
  actions,
  onBack,
}: {
  icon: LucideIcon
  title: string
  status?: PageStatus
  meta?: ReactNode
  info?: ReactNode
  tabs?: ReactNode
  actions?: ReactNode
  onBack?: () => void
}) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-3 border-b border-sidebar-border px-4">
      {onBack && (
        <button
          type="button"
          aria-label="返回"
          className="text-muted-foreground hover:bg-accent hover:text-foreground -ml-1.5 grid size-7 shrink-0 place-items-center rounded-md transition-colors"
          onClick={onBack}
        >
          <ArrowLeft className="size-3.5" />
        </button>
      )}
      <span
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-md border transition-colors",
          status ? STATUS_TILE[status] : "bg-muted/40 text-muted-foreground"
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <div className="flex min-w-0 shrink items-center gap-1.5">
        <h1 className="truncate text-sm leading-5 font-semibold">{title}</h1>
        {status && <StatusDot state={status} />}
        {meta}
        {info && <InfoTooltip label={`${title}说明`}>{info}</InfoTooltip>}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto">
        {tabs}
      </div>
      {actions && (
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      )}
    </div>
  )
}