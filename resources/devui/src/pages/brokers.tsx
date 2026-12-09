import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "@/lib/toast"
import { ArrowDown, ArrowUp, ArrowUpRight, Plus, RadioTower, Search } from "lucide-react"

import { SegmentedTabs } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateTime, formatDuration } from "@/lib/format"
import { cn } from "@/lib/utils"
import { brokerApi } from "@/features/broker/api"
import { BrokerDialog } from "@/features/broker/broker-dialog"
import {
  BROKER_METRIC_RANGES,
  brokerMetricWindow,
  fetchBrokerMetrics,
  type BrokerMetricData,
  type BrokerMetricRange,
} from "@/features/broker/broker-metrics"
import { BrokerMetricsPanel } from "@/features/broker/broker-metrics-panel"
import type { Broker, BrokerForm, ManagerConfig } from "@/features/broker/types"
import { formatBytes, toManagerConfig } from "@/features/broker/types"
import type { MonitorWindow } from "@/features/central/monitoring"
import { useServerEvent } from "@/features/server-events/use-server-events"

export function BrokersPage() {
  const navigate = useNavigate()
  const [records, setRecords] = useState<Broker[]>([])
  const [managerConfig, setManagerConfig] = useState<ManagerConfig | null>(null)
  const [keyword, setKeyword] = useState("")
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [metricWindow] = useState<MonitorWindow>(() => brokerMetricWindow())
  const [metrics, setMetrics] = useState<Record<string, BrokerMetricData>>({})
  const [metricsLoading, setMetricsLoading] = useState(true)
  const [metricsError, setMetricsError] = useState(false)
  const [ranges, setRanges] = useState<Record<string, BrokerMetricRange>>({})
  const [rangeLoading, setRangeLoading] = useState<Record<string, boolean>>({})
  const [rangeError, setRangeError] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await brokerApi.list()
      setRecords(result.records ?? [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载中继节点失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const refresh = useCallback(async () => {
    try {
      const result = await brokerApi.list()
      setRecords(result.records ?? [])
    } catch {
      return
    }
  }, [])

  const refreshTimer = useRef<number | null>(null)
  useServerEvent(["broker.online", "broker.offline"], () => {
    if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(() => {
      refreshTimer.current = null
      void refresh()
    }, 400)
  })

  useEffect(() => {
    return () => {
      if (refreshTimer.current !== null) window.clearTimeout(refreshTimer.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setMetricsLoading(true)
    setMetricsError(false)
    fetchBrokerMetrics(metricWindow)
      .then((data) => {
        if (!cancelled) setMetrics(data)
      })
      .catch((err) => {
        if (cancelled) return
        setMetricsError(true)
        toast.error(err instanceof Error ? err.message : "加载中继节点指标失败")
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [metricWindow])

  const openDialog = useCallback(async () => {
    setDialogOpen(true)
    try {
      const cfg = await brokerApi.effectConfig()
      setManagerConfig(toManagerConfig(cfg))
    } catch {
      setManagerConfig(null)
    }
  }, [])

  const filtered = useMemo(() => {
    const search = keyword.trim().toLowerCase()
    if (!search) return records
    return records.filter((item) =>
      [item.name, item.slug, ...item.exposes.map((e) => e.addr)].some((value) =>
        value?.toLowerCase().includes(search)
      )
    )
  }, [keyword, records])

  const changeRange = useCallback(
    async (slug: string, range: BrokerMetricRange) => {
      setRanges((prev) => ({ ...prev, [slug]: range }))
      setRangeLoading((prev) => ({ ...prev, [slug]: true }))
      setRangeError((prev) => ({ ...prev, [slug]: false }))
      try {
        const data = await fetchBrokerMetrics(brokerMetricWindow(range), [slug])
        setMetrics((prev) => ({
          ...prev,
          [slug]: data[slug] ?? { cpu: [], mem: [], net: [] },
        }))
      } catch {
        setRangeError((prev) => ({ ...prev, [slug]: true }))
      } finally {
        setRangeLoading((prev) => ({ ...prev, [slug]: false }))
      }
    },
    []
  )

  const create = async (form: BrokerForm) => {
    setSaving(true)
    try {
      await brokerApi.create(form)
      toast.success("中继节点已创建")
      setDialogOpen(false)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "创建中继节点失败")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72 max-w-full">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={keyword}
            placeholder="搜索名称、标识或地址"
            className="h-7 pl-9"
            onChange={(event) => setKeyword(event.target.value)}
          />
        </div>
        <Button size="sm" onClick={() => void openDialog()}>
          <Plus /> 新建
        </Button>
        <span className="text-muted-foreground ml-auto inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11px] tabular-nums">
          {loading && records.length === 0 ? "加载中…" : `共 ${records.length} 个`}
          {records.length > 0 && (
            <span className="text-muted-foreground/70">
              · 在线 {records.filter((item) => item.status).length}
            </span>
          )}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
        {loading && records.length === 0 ? (
          <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
            加载中…
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3 text-xs">
            <span className="bg-muted/40 grid size-10 place-items-center rounded-md border">
              <RadioTower className="size-5 opacity-60" />
            </span>
            <span>{records.length === 0 ? "暂无中继节点" : "没有匹配项"}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5">
            {filtered.map((broker) => {
              const range = ranges[broker.slug] ?? "6h"
              return (
                <div key={broker.id} className="bg-card flex flex-col rounded-lg border">
                  <div className="flex flex-wrap items-center gap-2.5 border-b px-3 py-2">
                    <span className="bg-muted/40 text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md border">
                      <RadioTower className="size-3.5" />
                    </span>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/brokers/${broker.slug}`)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          navigate(`/brokers/${broker.slug}`)
                        }
                      }}
                      className="group/info flex min-w-0 cursor-pointer items-center gap-2.5"
                    >
                      <TooltipHint content={brokerTitle(broker)}>
                        <h2 className="min-w-0 truncate text-[13px] font-medium">
                          {brokerTitle(broker)}
                        </h2>
                      </TooltipHint>
                      <TooltipHint content={broker.status ? "在线" : "离线"}>
                        <span
                          role="status"
                          aria-label={broker.status ? "在线" : "离线"}
                          className="inline-flex shrink-0 cursor-help items-center"
                        >
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              broker.status
                                ? "bg-green-500"
                                : "bg-muted-foreground/50"
                            )}
                          />
                        </span>
                      </TooltipHint>
                      <ArrowUpRight className="text-muted-foreground group-hover/info:text-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-hover/info:opacity-100" />
                    </div>

                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      <TrafficField
                        direction="up"
                        value={formatBytes(broker.tunnel_stat?.transmit_bytes ?? 0)}
                      />
                      <TrafficField
                        direction="down"
                        value={formatBytes(broker.tunnel_stat?.receive_bytes ?? 0)}
                      />
                      <SegmentedTabs
                        value={range}
                        onChange={(next) => void changeRange(broker.slug, next)}
                        items={BROKER_METRIC_RANGES.map((item) => ({
                          value: item.key,
                          label: item.label,
                        }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/brokers/${broker.slug}`)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault()
                          navigate(`/brokers/${broker.slug}`)
                        }
                      }}
                      className="group/info flex min-w-0 cursor-pointer flex-col gap-2.5 p-3 lg:border-r"
                    >
                      <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
                        <BrokerField
                          label="主机名"
                          value={broker.execute_stat?.hostname || "—"}
                        />
                        <BrokerField
                          label="平台"
                          value={
                            [broker.execute_stat?.goos, broker.execute_stat?.goarch]
                              .filter(Boolean)
                              .join("/") || "—"
                          }
                        />
                        <BrokerField
                          label="版本号"
                          value={broker.execute_stat?.version || "—"}
                          mono
                        />
                        <BrokerField
                          label="隧道类型"
                          value={broker.tunnel_stat?.library || "—"}
                        />
                        <BrokerField
                          label="活跃子流"
                          value={String(broker.active_streams ?? 0)}
                        />
                        <BrokerField
                          label="累计子流"
                          value={String(broker.tunnel_stat?.cumulative ?? 0)}
                        />
                        <BrokerField
                          label="本地地址"
                          value={broker.tunnel_stat?.local_addr || "—"}
                          mono
                        />
                        <BrokerField
                          label="中心端地址"
                          value={broker.tunnel_stat?.remote_addr || "—"}
                          mono
                        />
                        <BrokerField
                          label="连接时间"
                          value={
                            broker.tunnel_stat?.connected_at
                              ? formatDateTime(broker.tunnel_stat.connected_at)
                              : "—"
                          }
                        />
                        <BrokerField
                          label="持续时长"
                          value={duration(broker.tunnel_stat?.connected_at, now)}
                        />
                        <BrokerField
                          label="最近心跳"
                          value={
                            broker.heartbeat_at
                              ? formatDateTime(broker.heartbeat_at)
                              : "—"
                          }
                        />
                      </div>
                      {broker.exposes.length > 0 && (
                        <div>
                          <div className="text-muted-foreground text-[10px] tracking-wide">
                            对外暴露
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {broker.exposes.slice(0, 3).map((expose) => (
                              <span
                                key={expose.addr}
                                className="bg-muted/40 text-muted-foreground inline-flex h-5 items-center rounded border px-1.5 font-mono text-[10px]"
                              >
                                {expose.addr}
                              </span>
                            ))}
                            {broker.exposes.length > 3 && (
                              <span className="text-muted-foreground inline-flex h-5 items-center rounded border px-1.5 text-[10px]">
                                +{broker.exposes.length - 3}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 p-3">
                      <BrokerMetricsPanel
                        data={metrics[broker.slug]}
                        window={brokerMetricWindow(range)}
                        loading={metricsLoading || Boolean(rangeLoading[broker.slug])}
                        error={metricsError || Boolean(rangeError[broker.slug])}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <BrokerDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        managerConfig={managerConfig}
        submitting={saving}
        onSubmit={create}
      />
    </div>
  )
}

function duration(connectedAt: string | undefined, now: number): string {
  if (!connectedAt) return "—"
  const started = new Date(connectedAt).getTime()
  if (Number.isNaN(started)) return "—"
  return formatDuration((now - started) / 1000)
}

function brokerTitle(broker: Broker): string {
  return [broker.slug, broker.name].filter(Boolean).join(" · ") || "—"
}

function BrokerField({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="min-w-0">
      <div className="text-muted-foreground text-[10px] tracking-wide">{label}</div>
      <TooltipHint content={value}>
        <div className={cn("mt-0.5 truncate text-xs", mono && "font-mono")}>{value}</div>
      </TooltipHint>
    </div>
  )
}

function TrafficField({
  direction,
  value,
}: {
  direction: "up" | "down"
  value: string
}) {
  const Icon = direction === "up" ? ArrowUp : ArrowDown
  return (
    <span className="bg-muted/40 text-muted-foreground inline-flex h-5 items-center gap-1 rounded border px-1.5 font-mono text-[10px] tabular-nums">
      <Icon
        className={cn(
          "size-2.5",
          direction === "up" ? "text-green-500" : "text-amber-500"
        )}
      />
      {value}
    </span>
  )
}