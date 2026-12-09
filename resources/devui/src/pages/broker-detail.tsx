import { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { toast } from "@/lib/toast"
import {
  Activity,
  CalendarClock,
  FolderOpen,
  Gauge,
  GitBranch,
  Globe2,
  History,
  Info,
  Loader2,
  Package,
  Puzzle,
  RadioTower,
  Save,
  Server,
  Settings2,
  Terminal,
} from "lucide-react"

import { PageHeader, SegmentedTabs } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { brokerApi } from "@/features/broker/api"
import { ConfigEditor } from "@/features/broker/config-editor"
import { ConfigDiff } from "@/features/broker/config-diff"
import { BasicTab } from "@/features/broker/basic-tab"
import { HistorySection } from "@/features/broker/history"
import { RouteApiSection } from "@/features/broker/route-api"
import { SubstreamsSection } from "@/features/broker/substreams"
import { BrokerCrontab } from "@/features/broker/crontab"
import { SoftwareSection } from "@/features/broker/software"
import { WebDavExplorer } from "@/features/broker/webdav-explorer"
import { brokerDavEndpoint } from "@/features/broker/webdav"
import { WebTerminal } from "@/components/web-terminal"
import { MetricsMonitoring } from "@/features/central/monitoring"
import { SystemProcessSection } from "@/features/system-process/system-process"
import { emptyConfig, toManagerConfig } from "@/features/broker/types"
import type {
  Broker,
  BrokerConfig,
  BrokerConnectHistory,
  BrokerForm,
  ExposeAddress,
  ManagerConfig,
} from "@/features/broker/types"
import { useServerEvent } from "@/features/server-events/use-server-events"

type Tab =
  | "monitor"
  | "basic"
  | "config"
  | "history"
  | "substreams"
  | "crontab"
  | "software"
  | "files"
  | "processes"
  | "terminal"
  | "brokerRoutes"
  | "agentRoutes"
  | "exposeRoutes"

const TABS: Array<{ value: Tab; label: string; icon: typeof Gauge; onlineOnly?: boolean }> = [
  { value: "monitor", label: "运行监控", icon: Gauge },
  { value: "basic", label: "基本信息", icon: Info },
  { value: "config", label: "配置信息", icon: Settings2 },
  { value: "history", label: "连接历史", icon: History },
  { value: "substreams", label: "活跃子流", icon: GitBranch, onlineOnly: true },
  { value: "crontab", label: "定时任务", icon: CalendarClock, onlineOnly: true },
  { value: "software", label: "软件信息", icon: Package, onlineOnly: true },
  { value: "files", label: "文件管理", icon: FolderOpen, onlineOnly: true },
  { value: "processes", label: "系统进程", icon: Activity, onlineOnly: true },
  { value: "terminal", label: "虚拟终端", icon: Terminal, onlineOnly: true },
  { value: "brokerRoutes", label: "中心端侧接口", icon: Server, onlineOnly: true },
  { value: "agentRoutes", label: "探针侧接口", icon: Puzzle, onlineOnly: true },
  { value: "exposeRoutes", label: "用户侧接口", icon: Globe2, onlineOnly: true },
]

const FILL_TABS: Tab[] = [
  "files",
  "processes",
  "terminal",
  "brokerRoutes",
  "agentRoutes",
  "exposeRoutes",
]

export function BrokerDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const [broker, setBroker] = useState<Broker | null>(null)
  const [managerConfig, setManagerConfig] = useState<ManagerConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [tab, setTab] = useState<Tab>("monitor")

  const [name, setName] = useState("")
  const [exposes, setExposes] = useState<ExposeAddress[]>([])
  const [config, setConfig] = useState<BrokerConfig>(emptyConfig)

  const [history, setHistory] = useState<BrokerConnectHistory[]>([])
  const [historyTotal, setHistoryTotal] = useState(0)
  const [historyPage, setHistoryPage] = useState(1)
  const [historySize, setHistorySize] = useState(24)
  const [historyLoading, setHistoryLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await brokerApi.info(slug)
      setBroker(data)
      setName(data.name ?? "")
      setExposes(data.exposes?.length ? data.exposes.map((e) => ({ ...e })) : [])
      setConfig(data.config ?? emptyConfig)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载中继节点失败")
    } finally {
      setLoading(false)
    }
  }, [slug])

  const loadHistory = useCallback(
    async (page: number, size: number) => {
      if (!broker) return
      setHistoryLoading(true)
      try {
        const data = await brokerApi.connectHistories(broker.slug, page, size)
        setHistory(data.records ?? [])
        setHistoryTotal(data.total ?? 0)
        setHistoryPage(data.page ?? page)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "加载连接历史失败")
      } finally {
        setHistoryLoading(false)
      }
    },
    [broker]
  )

  useEffect(() => {
    void load()
  }, [load])

  useServerEvent(["broker.online", "broker.offline"], (event) => {
    const data = event.data as { slug?: string } | null
    if (!data?.slug || data.slug !== slug) return
    const online = event.event === "broker.online"
    setBroker((prev) => (prev ? { ...prev, status: online } : prev))
  })

  useEffect(() => {
    if (tab !== "config") return
    let cancelled = false
    brokerApi
      .effectConfig()
      .then((cfg) => {
        if (!cancelled) setManagerConfig(toManagerConfig(cfg))
      })
      .catch(() => {
        if (!cancelled) setManagerConfig(null)
      })

    return () => {
      cancelled = true
    }
  }, [tab])

  useEffect(() => {
    if (tab !== "history" || !broker) return
    void loadHistory(historyPage, historySize)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, broker])

  const changeHistoryPage = (page: number) => {
    setHistoryPage(page)
    void loadHistory(page, historySize)
  }

  const changeHistorySize = (size: number) => {
    setHistorySize(size)
    void loadHistory(1, size)
  }

  const updateExpose = (index: number, patch: Partial<ExposeAddress>) =>
    setExposes((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  const save = async () => {
    if (!broker) return
    const validExposes = exposes.filter(
      (item) => item.name.trim() && item.addr.trim()
    )
    if (!name.trim() || validExposes.length === 0) {
      toast.error("名称和暴露地址不能为空")
      return
    }
    const form: BrokerForm = { slug, name, exposes: validExposes, config }
    setSaving(true)
    try {
      await brokerApi.update(form)
      toast.success("中继节点已更新")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "更新中继节点失败")
    } finally {
      setSaving(false)
    }
  }

  const title = broker?.name || slug || "中继节点"
  const online = Boolean(broker?.status)
  const fill = FILL_TABS.includes(tab)

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={RadioTower}
        title={title}
        onBack={() => navigate(-1)}
        meta={
          <>
            <span className="text-muted-foreground shrink-0 font-mono text-[11px]">{slug}</span>
            {broker && (
              <TooltipHint content={online ? "在线" : "离线"}>
                <span
                  role="status"
                  aria-label={online ? "在线" : "离线"}
                  className="inline-flex shrink-0 cursor-help items-center"
                >
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      online ? "bg-green-500" : "bg-muted-foreground/50"
                    )}
                  />
                </span>
              </TooltipHint>
            )}
          </>
        }
        tabs={
          <SegmentedTabs
            dense
            items={TABS.map((item) => ({
              value: item.value,
              label: item.label,
              icon: item.icon,
              disabled: Boolean(item.onlineOnly) && broker !== null && !online,
            }))}
            value={tab}
            onChange={setTab}
            onBlockedClick={() => toast.error("中继节点离线，无法访问该功能")}
          />
        }
        actions={
          (tab === "basic" || tab === "config") && (
            <Button size="sm" disabled={saving || loading} onClick={() => void save()}>
              <Save /> {saving ? "保存中…" : "保存"}
            </Button>
          )
        }
      />

      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="text-muted-foreground size-5 animate-spin" />
        </div>
      ) : !broker ? (
        <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
          未找到该中继节点
        </div>
      ) : (
        <div
          className={
            fill
              ? "flex min-h-0 flex-1 flex-col px-4 py-3"
              : "min-h-0 flex-1 overflow-y-auto px-4 py-3"
          }
        >
          {tab === "monitor" && (
            <MetricsMonitoring appname="ssoc-broker" instance={slug} />
          )}

          {tab === "basic" && (
            <BasicTab
              broker={broker}
              slug={slug}
              name={name}
              setName={setName}
              exposes={exposes}
              onChangeExposes={setExposes}
              onUpdateExpose={updateExpose}
            />
          )}

          {tab === "config" && (
            <div className="flex w-full flex-col gap-3">
              <ConfigEditor
                config={config}
                managerConfig={managerConfig}
                onChange={setConfig}
              />
              <ConfigDiff
                slug={slug}
                config={config}
                managerConfig={managerConfig}
                online={broker.status}
              />
            </div>
          )}

          {tab === "files" && (
            <WebDavExplorer
              {...brokerDavEndpoint(slug)}
              title={broker?.name || slug}
            />
          )}

          {tab === "processes" && <SystemProcessSection slug={slug} />}

          {tab === "terminal" && (
            <WebTerminal
              path={`/api/v3/br/${slug}/api/v3/system/pty`}
              title={broker?.name || slug}
            />
          )}

          {tab === "history" && (
            <HistorySection
              history={history}
              historyPage={historyPage}
              historySize={historySize}
              historyTotal={historyTotal}
              historyLoading={historyLoading}
              onHistoryPageChange={changeHistoryPage}
              onHistorySizeChange={changeHistorySize}
            />
          )}

          {tab === "substreams" && <SubstreamsSection slug={slug} />}

          {tab === "crontab" && <BrokerCrontab slug={slug} />}

          {tab === "software" && <SoftwareSection slug={slug} />}

          {tab === "brokerRoutes" && (
            <RouteApiSection slug={slug} online={broker.status} kind="managers" />
          )}

          {tab === "agentRoutes" && (
            <RouteApiSection slug={slug} online={broker.status} kind="agents" />
          )}

          {tab === "exposeRoutes" && (
            <RouteApiSection slug={slug} online={broker.status} kind="exposes" />
          )}
        </div>
      )}
    </div>
  )
}