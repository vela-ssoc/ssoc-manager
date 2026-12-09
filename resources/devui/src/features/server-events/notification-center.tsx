import { useEffect, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ChevronRight,
  Circle,
  Inbox,
  Trash2,
} from "lucide-react"

import { SegmentedTabs } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Switch } from "@/components/ui/switch"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { eventToneStyles, renderServerEvent } from "./event-renderers"
import {
  markAllServerEventsRead,
  markServerEventRead,
  removeServerEvent,
  toggleServerEventRead,
  useServerEventHistory,
  type ServerEventRecord,
} from "./history"
import {
  setServerEventsEnabled,
  useServerEventsEnabled,
} from "./preferences"

type Filter = "all" | "unread"

export function NotificationCenter() {
  const records = useServerEventHistory()
  const enabled = useServerEventsEnabled()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState<Filter>("all")
  const containerRef = useRef<HTMLDivElement>(null)
  const unread = records.reduce((sum, record) => sum + (record.read ? 0 : 1), 0)

  const visible = useMemo(
    () => (filter === "unread" ? records.filter((record) => !record.read) : records),
    [filter, records]
  )

  const groups = useMemo(() => groupByDay(visible), [visible])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative shrink-0">
      <TooltipHint content={enabled ? "通知" : "通知（已静音）"}>
        <button
          type="button"
          aria-label={
            !enabled
              ? "通知（已静音）"
              : unread > 0
                ? `通知（${unread} 条未读）`
                : "通知"
          }
          aria-expanded={open}
          className={cn(
            "relative flex size-7 items-center justify-center rounded-md transition-colors",
            open
              ? "bg-sidebar-accent text-sidebar-accent-foreground"
              : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
          )}
          onClick={() => setOpen((value) => !value)}
        >
          {enabled ? <Bell className="size-4" /> : <BellOff className="size-4" />}
          {unread > 0 && (
            <span className="bg-primary text-primary-foreground ring-sidebar absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] leading-none font-medium ring-2">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </TooltipHint>

      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full left-[calc(100%+0.5rem)] z-50 mt-2 flex max-h-[70vh] w-[26rem] max-w-[calc(100vw-15rem)] flex-col overflow-hidden rounded-lg border shadow-xl shadow-black/25">
          <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
            <span className="bg-muted/50 text-muted-foreground grid size-5 shrink-0 place-items-center rounded border">
              <Bell className="size-3" />
            </span>
            <span className="text-[13px] font-medium">通知中心</span>
            {unread > 0 && (
              <span className="bg-primary/10 text-primary rounded px-1.5 text-[10px] leading-4 font-medium tabular-nums">
                {unread}
              </span>
            )}
            <TooltipHint content="全部标记为已读">
              <button
                type="button"
                aria-label="全部标记为已读"
                disabled={unread === 0}
                className="text-muted-foreground hover:bg-accent hover:text-foreground ml-auto flex size-6 items-center justify-center rounded transition-colors disabled:opacity-40"
                onClick={markAllServerEventsRead}
              >
                <CheckCheck className="size-3.5" />
              </button>
            </TooltipHint>
          </div>

          <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b px-3">
            <SegmentedTabs
              dense
              items={[
                { value: "all" as const, label: "全部" },
                { value: "unread" as const, label: "未读" },
              ]}
              value={filter}
              onChange={setFilter}
            />
            <span className="text-muted-foreground text-[10px] tabular-nums">
              {visible.length} 条
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.length === 0 ? (
              <div className="text-muted-foreground flex flex-col items-center gap-2 px-4 py-12 text-xs">
                <span className="bg-muted/40 grid size-9 place-items-center rounded-lg border">
                  <Inbox className="size-4 opacity-70" />
                </span>
                <span>{filter === "unread" ? "没有未读通知" : "暂无通知"}</span>
                <span className="text-[10px] opacity-70">
                  中继节点上下线等事件会出现在这里
                </span>
              </div>
            ) : (
              groups.map((group) => (
                <div key={group.label}>
                  <div className="bg-popover text-muted-foreground sticky top-0 z-10 flex items-center gap-1.5 border-b border-border/40 px-3 py-1 text-[10px]">
                    <span className="font-medium">{group.label}</span>
                    <span className="opacity-60 tabular-nums">{group.records.length}</span>
                  </div>
                  <div className="divide-y divide-border/50">
                    {group.records.map((record) => (
                      <NotificationRow
                        key={record.id}
                        record={record}
                        onNavigate={() => setOpen(false)}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t px-3 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium">订阅通知</div>
              <p className="text-muted-foreground mt-0.5 truncate text-[10px]">
                {enabled ? "已连接事件流，最多保留 200 条" : "已静音，不再接收新通知"}
              </p>
            </div>
            <Switch
              checked={enabled}
              label="订阅通知"
              onCheckedChange={setServerEventsEnabled}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function NotificationRow({
  record,
  onNavigate,
}: {
  record: ServerEventRecord
  onNavigate: () => void
}) {
  const presentation = renderServerEvent(record.event, record.data)
  const tone = eventToneStyles[presentation.tone]
  const Icon = presentation.icon

  return (
    <div className="group relative">
      <button
        type="button"
        className={cn(
          "hover:bg-muted/40 flex w-full items-start gap-2.5 px-3 py-2.5 pr-24 text-left transition-colors",
          !record.read && "bg-primary/[0.04]"
        )}
        onClick={() => markServerEventRead(record.id)}
      >
        <span
          className={cn(
            "relative mt-px grid size-7 shrink-0 place-items-center rounded-md",
            tone.icon,
            record.read && "opacity-60"
          )}
        >
          <Icon className="size-4" />
          {!record.read && (
            <span className="bg-primary ring-popover absolute -top-0.5 -right-0.5 size-1.5 rounded-full ring-2" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-xs leading-5",
                record.read ? "text-muted-foreground" : "font-medium"
              )}
            >
              {presentation.title}
            </span>
            <TooltipHint content={formatDateTime(record.receivedAt)}>
              <span className="text-muted-foreground shrink-0 text-[10px] leading-5 tabular-nums group-hover:opacity-0">
                {relativeTime(record.receivedAt)}
              </span>
            </TooltipHint>
          </span>
          {presentation.content && (
            <span
              className={cn(
                "mt-0.5 line-clamp-2 block text-[11px] leading-relaxed",
                record.read && "opacity-70"
              )}
            >
              {presentation.content}
            </span>
          )}
        </span>
      </button>

      <div className="bg-popover absolute top-1.5 right-2 hidden items-center gap-0.5 rounded-md border px-0.5 py-0.5 shadow-sm group-hover:flex group-focus-within:flex">
        {presentation.href && (
          <Link
            to={presentation.href}
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-5 items-center gap-0.5 rounded px-1.5 text-[10px] transition-colors"
            onClick={() => {
              markServerEventRead(record.id)
              onNavigate()
            }}
          >
            查看
            <ChevronRight className="size-3" />
          </Link>
        )}
        <TooltipHint content={record.read ? "标记未读" : "标记已读"}>
          <button
            type="button"
            aria-label={record.read ? "标记未读" : "标记已读"}
            className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-5 items-center justify-center rounded transition-colors"
            onClick={() => toggleServerEventRead(record.id)}
          >
            {record.read ? <Circle className="size-3.5" /> : <Check className="size-3.5" />}
          </button>
        </TooltipHint>
        <TooltipHint content="删除通知">
          <button
            type="button"
            aria-label="删除通知"
            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive flex size-5 items-center justify-center rounded transition-colors"
            onClick={() => removeServerEvent(record.id)}
          >
            <Trash2 className="size-3.5" />
          </button>
        </TooltipHint>
      </div>
    </div>
  )
}

function groupByDay(
  records: ServerEventRecord[]
): Array<{ label: string; records: ServerEventRecord[] }> {
  const buckets: Array<{ label: string; records: ServerEventRecord[] }> = []
  for (const record of records) {
    const label = dayLabel(record.receivedAt)
    const bucket = buckets.find((item) => item.label === label)
    if (bucket) bucket.records.push(record)
    else buckets.push({ label, records: [record] })
  }
  return buckets
}

function dayLabel(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "更早"
  const now = new Date()
  const startOf = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(now) - startOf(date)) / 86_400_000)
  if (days <= 0) return "今天"
  if (days === 1) return "昨天"
  return "更早"
}

function relativeTime(value: string): string {
  const time = new Date(value).getTime()
  if (Number.isNaN(time)) return "—"
  const diff = Date.now() - time
  if (diff < 60_000) return "刚刚"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
  const days = Math.floor(diff / 86_400_000)
  if (days < 30) return `${days} 天前`
  if (days < 365) return `${Math.floor(days / 30)} 个月前`
  return `${Math.floor(days / 365)} 年前`
}