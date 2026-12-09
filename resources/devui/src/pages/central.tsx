import { useState } from "react"
import {
  Activity,
  CalendarClock,
  FolderOpen,
  Gauge,
  Globe2,
  Info,
  Route,
  ServerCog,
  Settings2,
  Terminal,
} from "lucide-react"

import { PageHeader, SegmentedTabs } from "@/components/page-header"
import { WebTerminal } from "@/components/web-terminal"
import { WebDavExplorer } from "@/features/broker/webdav-explorer"
import { centralDavEndpoint } from "@/features/broker/webdav"
import { CentralConfigSection } from "@/features/central/config"
import { CentralBasicInfo } from "@/features/central/basic-info"
import { MetricsMonitoring } from "@/features/central/monitoring"
import { CentralCrontab } from "@/features/central/crontab"
import { CentralRoutes } from "@/features/central/routes"
import { SystemProcessSection } from "@/features/system-process/system-process"

type Tab =
  | "monitor"
  | "basic"
  | "config"
  | "crontab"
  | "brokerRoutes"
  | "exposeRoutes"
  | "files"
  | "processes"
  | "terminal"

const TABS: Array<{ value: Tab; label: string; icon: typeof Gauge }> = [
  { value: "monitor", label: "运行监控", icon: Gauge },
  { value: "basic", label: "基本信息", icon: Info },
  { value: "config", label: "配置信息", icon: Settings2 },
  { value: "crontab", label: "定时任务", icon: CalendarClock },
  { value: "files", label: "文件管理", icon: FolderOpen },
  { value: "processes", label: "系统进程", icon: Activity },
  { value: "terminal", label: "虚拟终端", icon: Terminal },
  { value: "brokerRoutes", label: "中继节点侧接口", icon: Route },
  { value: "exposeRoutes", label: "用户侧接口", icon: Globe2 },
]

const FILL_TABS: Tab[] = ["files", "processes", "terminal"]

export function CentralPage() {
  const [tab, setTab] = useState<Tab>("monitor")
  const fill = FILL_TABS.includes(tab)

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <PageHeader
        icon={ServerCog}
        title="中心端"
        info={
          <>
            <p>管理中心端自身的运行监控、配置与运维操作。</p>
            <p>接口列表展示中心端向中继节点与探针开放的路由。</p>
          </>
        }
        tabs={<SegmentedTabs dense items={TABS} value={tab} onChange={setTab} />}
      />

      <div
        className={
          fill
            ? "flex min-h-0 flex-1 flex-col px-4 py-3"
            : "min-h-0 flex-1 overflow-y-auto px-4 py-3"
        }
      >
        {tab === "monitor" && <MetricsMonitoring />}

        {tab === "basic" && <CentralBasicInfo />}

        {tab === "config" && <CentralConfigSection />}

        {tab === "crontab" && <CentralCrontab />}

        {tab === "brokerRoutes" && <CentralRoutes kind="brokers" />}

        {tab === "exposeRoutes" && <CentralRoutes kind="exposes" />}

        {tab === "files" && (
          <WebDavExplorer {...centralDavEndpoint()} title="中心端" />
        )}

        {tab === "processes" && <SystemProcessSection />}

        {tab === "terminal" && <WebTerminal path="/api/v3/system/pty" title="中心端" />}
      </div>
    </div>
  )
}