import { useCallback, useEffect, useRef, useState } from "react"
import {
  Activity,
  CircleAlert,
  Cpu,
  EthernetPort,
  Loader2,
  Minus,
  Network,
  Play,
  PlugZap,
  Power,
  RotateCcw,
  ScrollText,
  Settings2,
  SquareTerminal,
  Terminal,
  X,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { TooltipHint } from "@/components/tooltip-hint"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { toast } from "@/lib/toast"
import { formatBytes } from "@/features/broker/types"
import { formatDateTime } from "@/lib/format"

import { ConsoleWindow } from "./console-window"
import { SystemMonitor } from "./system-monitor"
import { KernelLog } from "./kernel-log"
import { PortMap } from "./port-map"
import { attachPortBridge, ensureServiceWorker, storedMappedPorts, storeMappedPorts } from "./port-bridge"
import { createDohLookup } from "./dns"
import { DebianIcon } from "./icons"
import { LAUNCH_KEY, storedLaunch, type LaunchOptions } from "./launch-options"
import { LaunchSettings } from "./launch-settings"

import type { InstanceStats, KernelHandle, ShmFile } from "unkernel/web"
import type { HandleSource, Wland, WindowEntry } from "wland/client"

type Phase = "idle" | "booting" | "ready" | "exited" | "error"
type NetState = "connecting" | "online" | "offline" | "disabled"

const DISTRO_FILE = "distros/debian.erofs"
const BASE_URL = import.meta.env.BASE_URL.endsWith("/")
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`
const LOCAL_DISTRO = `${BASE_URL}${DISTRO_FILE}`
const REMOTE_DISTRO =
  "https://mirror.unkernel.dev/github/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/debian.erofs"
const MIN_LOCAL_DISTRO_SIZE = 10 * 1024 * 1024
const DEFAULT_WISP = "wss://anura.pro"
const WISP_KEY = "devui.unkernel.wisp"

const ROUTES: Record<string, string> = {
  "deb.debian.org": "https://mirror.unkernel.dev/deb",
  "mirror.unkernel.dev": "https://mirror.unkernel.dev",
}

const MIRROR_ORIGINS = new Set(["localhost", "unkernel.dev"])

function aptRoutes(): Record<string, string> {
  if (!MIRROR_ORIGINS.has(window.location.hostname)) return {}
  return ROUTES
}

const LAUNCHERS = [
  { id: "terminal", label: "终端", icon: SquareTerminal, action: "console" },
  { id: "monitor", label: "系统监控", icon: Cpu, action: "monitor" },
  { id: "kernel-log", label: "内核日志", icon: ScrollText, action: "kernlog" },
  { id: "ports", label: "端口映射", icon: Network, action: "ports" },
] as const

function storedWisp(): string {
  try {
    return localStorage.getItem(WISP_KEY) || DEFAULT_WISP
  } catch {
    return DEFAULT_WISP
  }
}

async function resolveDistro(): Promise<{ url: string; local: boolean }> {
  try {
    const response = await fetch(LOCAL_DISTRO, { method: "HEAD", cache: "no-store" })
    const size = Number(response.headers.get("content-length") ?? 0)
    const type = response.headers.get("content-type") ?? ""
    if (response.ok && size > MIN_LOCAL_DISTRO_SIZE && !type.includes("text/html")) {
      return { url: LOCAL_DISTRO, local: true }
    }
  } catch {
    // fall through to the remote image
  }
  return { url: REMOTE_DISTRO, local: false }
}

function progressLabel(progress: { stage: string; total?: number; loaded?: number }): string {
  if (progress.stage === "download") {
    if (!progress.total) return "正在下载内核…"
    return `正在下载内核 ${Math.round(((progress.loaded ?? 0) / progress.total) * 100)}%`
  }
  if (progress.stage === "compile") return "正在编译内核…"
  if (progress.stage === "compiled") return "内核编译完成"
  if (progress.stage === "memory") return "正在分配内存…"
  if (progress.stage === "instantiate") return "正在实例化内核…"
  if (progress.stage === "start") return "正在启动 Debian…"
  return "正在启动…"
}

function shortUptime(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`
}

export function UnkernelDesktop() {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const vmRef = useRef<KernelHandle | null>(null)
  const wlRef = useRef<Wland | null>(null)
  const outputRef = useRef<(() => void) | null>(null)
  const bootingRef = useRef(false)
  const mountedRef = useRef(true)
  const readyRef = useRef(false)

  const [phase, setPhase] = useState<Phase>("idle")
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [windows, setWindows] = useState<WindowEntry[]>([])
  const [stats, setStats] = useState<InstanceStats | null>(null)
  const [net, setNet] = useState<NetState>("connecting")
  const [netNote, setNetNote] = useState<string | null>(null)
  const [wisp, setWisp] = useState(storedWisp)
  const [wispDraft, setWispDraft] = useState(storedWisp)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [consoleVm, setConsoleVm] = useState<KernelHandle | null>(null)
  const [bootLive, setBootLive] = useState<string[]>([])
  const [booted, setBooted] = useState(false)
  const [consoleRaise, setConsoleRaise] = useState(0)
  const [monitorRaise, setMonitorRaise] = useState(0)
  const [monitorVm, setMonitorVm] = useState<KernelHandle | null>(null)
  const [logVm, setLogVm] = useState<KernelHandle | null>(null)
  const [logRaise, setLogRaise] = useState(0)
  const [portsVm, setPortsVm] = useState<KernelHandle | null>(null)
  const [portsRaise, setPortsRaise] = useState(0)
  const [mappedPorts, setMappedPorts] = useState<number[]>(storedMappedPorts)
  const mappedRef = useRef(mappedPorts)
  const [appFocused, setAppFocused] = useState(false)
  const [focusTarget, setFocusTarget] = useState<"console" | "monitor" | "kernlog" | "ports" | "app" | null>("console")
  const [bootSeconds, setBootSeconds] = useState<number | undefined>(undefined)
  const [launchOpts, setLaunchOpts] = useState<LaunchOptions>(storedLaunch)
  const [now, setNow] = useState(() => new Date())
  const [commandOpen, setCommandOpen] = useState(false)
  const [commandDraft, setCommandDraft] = useState("")
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const lockReleaseRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    mappedRef.current = mappedPorts
  }, [mappedPorts])

  useEffect(() => {
    return attachPortBridge(
      () => vmRef.current,
      () => mappedRef.current
    )
  }, [])

  const togglePort = (port: number, enabled: boolean) => {
    void ensureServiceWorker()
    setMappedPorts((current) => {
      const next = enabled
        ? current.includes(port)
          ? current
          : [...current, port].sort((a, b) => a - b)
        : current.filter((item) => item !== port)
      mappedRef.current = next
      storeMappedPorts(next)
      return next
    })
  }

  const acquireInstance = useCallback(() => {
    const locks = navigator.locks
    if (!locks?.request) return Promise.resolve(true)
    return new Promise<boolean>((resolve) => {
      void locks.request("devui.unkernel.instance", { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false)
          return
        }
        resolve(true)
        return new Promise<void>((release) => {
          lockReleaseRef.current = release
        })
      })
    })
  }, [])

  const releaseInstance = useCallback(() => {
    lockReleaseRef.current?.()
    lockReleaseRef.current = null
  }, [])

  const applyWindows = useCallback(() => {
    const wl = wlRef.current
    if (!wl) return
    const entries = wl.windows()
    setWindows(entries)
    setAppFocused(entries.some((entry) => entry.focused))
    if (entries.some((entry) => entry.focused)) setFocusTarget("app")
    const container = containerRef.current
    if (container) {
      for (const entry of entries) {
        const element = container.querySelector(
          `[data-wland-window="${CSS.escape(String(entry.key))}"]`
        )
        element?.toggleAttribute("data-focused", Boolean(entry.focused))
      }
    }
  }, [])
  const openConsole = () => {
    const vm = vmRef.current
    if (!vm) return
    setBootLive([])
    setBooted(true)
    setConsoleVm(vm)
    setConsoleOpen(true)
    setFocusTarget("console")
  }

  const start = useCallback(async () => {
    if (bootingRef.current) return
    const container = containerRef.current
    if (!container) return
    if (!(await acquireInstance())) {
      toast.error("另一个标签页正在运行 unkernel，请先关闭后再试")
      return
    }
    bootingRef.current = true
    readyRef.current = false
    setConsoleOpen(true)
    setConsoleVm(null)
    setBootLive([])
    setBooted(false)
    setMonitorVm(null)
    setLogVm(null)
    setPortsVm(null)
    setWindows([])
    setError(null)
    setStats(null)
    setFocusTarget("console")
    setNet(launchOpts.network !== "off" ? "connecting" : "disabled")
    setNetNote(null)
    setProgress("正在加载 unkernel…")
    setPhase("booting")

    try {
      const { checkSupport, createKernel, dataDiskInfo, fetchRoutes, wispBackend } = await import("unkernel/web")
      const { createStreamLink, createWland } = await import("wland/client")

      const t0 = performance.now()
      const marks: { downloadStart?: number; compiledAt?: number; memoryAt?: number; instantiateAt?: number; startAt?: number } = {}
      let downloadTotal = 0
      const lines: string[] = []
      const push = (line: string) => {
        lines.push(line)
        setBootLive([...lines])
      }

      const supportAt = performance.now()
      let supportLine = "[  OK  ] Checked browser features"
      try {
        const support = await checkSupport()
        supportLine = `[  OK  ] Checked browser features (${Math.round(performance.now() - supportAt)} ms)${support.ok ? "" : " · 部分能力不可用"}`
      } catch {
        // ignore
      }
      push(supportLine)

      const onNetLog = (message: string) => {
        setNetNote(message)
        if (/wisp connected/i.test(message)) setNet("online")
        else if (/fail|error|refus|closed|unreachable/i.test(message)) setNet("offline")
      }

      let tail = ""
      let ready = false
      const wispUrl =
        launchOpts.network === "custom" ? wisp.trim() || DEFAULT_WISP : DEFAULT_WISP
      const distro = await resolveDistro()
      const vm = await createKernel({
        distro: distro.url,
        shm: true,
        cpus: launchOpts.cpus > 1 && !(typeof crossOriginIsolated !== "undefined" && crossOriginIsolated) ? 1 : launchOpts.cpus,
        memoryMiB: launchOpts.memoryMiB,
        jit: launchOpts.jit,
        disks: launchOpts.dataDisk
          ? [
            {
              kind: "data",
              template: "bundled",
              size: launchOpts.diskGiB * 1024 * 1024 * 1024,
            },
          ]
          : [],
        net:
          launchOpts.network === "off"
            ? undefined
            : fetchRoutes(wispBackend(wispUrl, { log: onNetLog, lookup: launchOpts.dns === "doh" ? createDohLookup(launchOpts.doh) : undefined }), aptRoutes(), { log: onNetLog }),
        onProgress: (value) => {
          setProgress(progressLabel(value))
          if (value.stage === "download") {
            if (!marks.downloadStart) marks.downloadStart = performance.now()
            downloadTotal = value.total || downloadTotal
            if (value.done) {
              push(
                `[  OK  ] Downloaded unkernel.wasm, ${(downloadTotal / 1048576).toFixed(1)} MiB (${Math.round(performance.now() - marks.downloadStart)} ms)`
              )
            }
          } else if (value.stage === "compiled") {
            marks.compiledAt = performance.now()
            push(`[  OK  ] Compiled the kernel (${Math.round(value.ms)} ms)`)
          } else if (value.stage === "memory") {
            marks.memoryAt = performance.now()
            const took = marks.compiledAt ? Math.round(marks.memoryAt - marks.compiledAt) : null
            push(`[  OK  ] Allocated ${value.mib} MiB of memory${took === null ? "" : ` (${took} ms)`}`)
          } else if (value.stage === "instantiate") {
            marks.instantiateAt = performance.now()
          } else if (value.stage === "start") {
            marks.startAt = performance.now()
          }
        },
        log: (message) => {
          setNetNote(message)
          if (/wisp connected/i.test(message)) setNet("online")
        },
      })
      if (!mountedRef.current) {
        void vm.stop()
        return
      }
      vmRef.current = vm
      setConsoleVm(vm)

      if (vm.distro) {
        push(
          `[  OK  ] Attached the Debian image (${(vm.distro.size / 1048576).toFixed(1)} MiB, ${distro.local ? "local" : "streamed"})`
        )
      }
      if (launchOpts.dataDisk) {
        const dataDiskSize = await dataDiskInfo()
          .then((info) => info.size)
          .catch(() => undefined)
        push(
          `[  OK  ] Attached the data disk /dev/wdb (${dataDiskSize ? formatBytes(dataDiskSize) : "persistent"} in IndexedDB)`
        )
      }
      push(
        marks.startAt && marks.instantiateAt
          ? `[  OK  ] Started Linux (${Math.round(marks.startAt - marks.instantiateAt)} ms)`
          : "[  OK  ] Started Linux"
      )

      const finish = () => {
        if (ready) return
        ready = true
        readyRef.current = true
        const debianMs = Math.round(performance.now() - (marks.startAt ?? t0))
        const uptime = (performance.now() - t0) / 1000
        push(`[  OK  ] Started Debian (${debianMs} ms)`)
        setBootSeconds(uptime)
        push("")
        setProgress(null)
        setBooted(true)
        setPhase("ready")
      }

      outputRef.current = vm.onOutput((bytes) => {
        tail = (tail + new TextDecoder().decode(bytes)).slice(-8000)
        if (tail.includes("⇒")) finish()
      })

      const shm = vm.shm
      const vsock = vm.vsock
      if (!shm || !vsock) throw new Error("Guest 缺少 shm/vsock 支持")

      const buffers: HandleSource<ShmFile> = {
        open: (handle) => {
          if (handle.kind !== "kwshm") throw new Error("不支持的缓冲区类型")
          return shm.openId(handle.id)
        },
        read: async (file, offset, dst) => {
          dst.set(await file.read(offset, dst.length))
        },
        view: (file, offset, length) => {
          try {
            return file.inPlace ? file.views(offset, length) : null
          } catch {
            return null
          }
        },
        close: (file) => file.close(),
      }

      const wl = await createWland({
        container,
        link: createStreamLink(vsock.listen(1023)),
        buffers,
        onWindowsChange: applyWindows,
        onFocusChange: applyWindows,
      })
      if (!mountedRef.current) {
        wl.dispose()
        return
      }
      wlRef.current = wl


      const probe = () => {
        let settled = false
        try {
          const socket = new WebSocket(wispUrl)
          const timer = window.setTimeout(() => {
            if (settled) return
            settled = true
            setNet("offline")
            try {
              socket.close()
            } catch {
              // ignore
            }
          }, 10000)
          socket.onopen = () => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            setNet("online")
            socket.close()
          }
          socket.onerror = () => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            setNet("offline")
          }
        } catch {
          setNet("offline")
        }
      }
      if (launchOpts.network !== "off") {
        probe()
      } else {
        setNet("disabled")
      }

      window.setTimeout(finish, 15000)

      void vm.exited.then((result) => {
        if (vmRef.current !== vm) return
        vmRef.current = null
        wlRef.current?.dispose()
        wlRef.current = null
        readyRef.current = false
        setWindows([])
        setConsoleOpen(false)
        setConsoleVm(null)
        setBooted(false)
        setMonitorVm(null)
        setLogVm(null)
        setPortsVm(null)
        releaseInstance()
        setPhase(result.kind === "stopped" ? "exited" : "error")
        setError(result.kind === "stopped" ? null : result.reason || result.kind)
      })
    } catch (reason) {
      setProgress(null)
      setError(reason instanceof Error ? reason.message : String(reason))
      setPhase("error")
      releaseInstance()
    } finally {
      bootingRef.current = false
    }
  }, [applyWindows, acquireInstance, releaseInstance, wisp, launchOpts])

  const stop = useCallback(async () => {
    setConsoleOpen(false)
    setConsoleVm(null)
    setBooted(false)
    setMonitorVm(null)
    setLogVm(null)
    setPortsVm(null)
    await vmRef.current?.stop()
    wlRef.current?.dispose()
    wlRef.current = null
    readyRef.current = false
    setWindows([])
    releaseInstance()
  }, [releaseInstance])

  const restart = useCallback(async () => {
    await stop()
    await start()
  }, [start, stop])

  useEffect(() => {
    if (phase !== "ready") return
    const vm = vmRef.current
    if (!vm) return
    const timer = window.setInterval(() => setStats(vm.stats()), 2000)
    setStats(vm.stats())
    return () => window.clearInterval(timer)
  }, [phase])

  useEffect(() => {
    return () => {
      outputRef.current?.()
      wlRef.current?.dispose()
      wlRef.current = null
      void vmRef.current?.stop()
      vmRef.current = null
      lockReleaseRef.current?.()
      lockReleaseRef.current = null
    }
  }, [])

  const manage = phase === "ready"
  const busy = phase === "booting"

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const clock = formatDateTime(now.toISOString()).slice(11, 16)
  const multiCpu = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated

  const updateWisp = (value: string) => {
    setWispDraft(value)
    setWisp(value)
    try {
      localStorage.setItem(WISP_KEY, value)
    } catch {
      // ignore
    }
  }

  const updateLaunch = (patch: Partial<LaunchOptions>) => {
    setLaunchOpts((current) => {
      const next = { ...current, ...patch }
      try {
        localStorage.setItem(LAUNCH_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const activateHost = (target: "console" | "monitor" | "kernlog" | "ports") => {
    wlRef.current?.input.blur()
    setAppFocused(false)
    setFocusTarget(target)
  }

  const openMonitor = () => {
    const vm = vmRef.current
    if (vm) {
      setMonitorVm(vm)
      setMonitorRaise((value) => value + 1)
      setFocusTarget("monitor")
    }
  }

  const focusConsole = () => {
    if (consoleOpen) {
      setConsoleRaise((value) => value + 1)
      setFocusTarget("console")
      return
    }
    openConsole()
  }

  const focusMonitor = () => {
    setMonitorRaise((value) => value + 1)
    setFocusTarget("monitor")
  }

  const openLog = () => {
    const vm = vmRef.current
    if (!vm) return
    setLogVm(vm)
    setLogRaise((value) => value + 1)
    setFocusTarget("kernlog")
  }

  const focusLog = () => {
    setLogRaise((value) => value + 1)
    setFocusTarget("kernlog")
  }

  const openPorts = () => {
    const vm = vmRef.current
    if (!vm) return
    void ensureServiceWorker()
    setPortsVm(vm)
    setPortsRaise((value) => value + 1)
    setFocusTarget("ports")
  }

  const focusPorts = () => {
    setPortsRaise((value) => value + 1)
    setFocusTarget("ports")
  }

  const launch = () => {
    openConsole()
  }

  const runCommand = () => {
    const vm = vmRef.current
    const command = commandDraft.trim()
    if (!vm || !command) return
    setCommandOpen(false)
    setCommandDraft("")
    vm.write(`wland ${command}\n`)
  }

  const saveWisp = () => {
    const value = wispDraft.trim() || DEFAULT_WISP
    try {
      localStorage.setItem(WISP_KEY, value)
    } catch {
      // ignore
    }
    setWisp(value)
    setSettingsOpen(false)
  }

  const resetDisk = async () => {
    setResetting(true)
    try {
      await stop()
      const { resetDataDisk } = await import("unkernel/web")
      await resetDataDisk()
      setResetOpen(false)
      setSettingsOpen(false)
      toast.success("已清空持久数据盘，下次启动为全新的 Debian")
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setResetting(false)
    }
  }

  const kernelLabel = busy
    ? (progress ?? "正在启动")
    : manage
      ? "Debian 运行中"
      : phase === "exited"
        ? "Debian 已停止"
        : phase === "error"
          ? "启动失败"
          : "未启动"
  const kernelTone = manage
    ? "text-[#d70a53]"
    : phase === "error"
      ? "text-red-600 dark:text-red-400"
      : "text-muted-foreground"
  const netLabel =
    net === "online"
      ? "WISP 已连接"
      : net === "offline"
        ? "WISP 不可用"
        : net === "disabled"
          ? "网络已关闭"
          : "WISP 连接中"
  const netTone =
    net === "online"
      ? "text-green-600 dark:text-green-400"
      : net === "offline"
        ? "text-red-600 dark:text-red-400"
        : net === "disabled"
          ? "text-muted-foreground"
          : "text-amber-600 dark:text-amber-400"

  return (
    <div className="relative h-full min-h-0 overflow-hidden">
      {phase !== "idle" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(160deg, rgb(67, 33, 80) 0%, rgb(30, 19, 54) 42%, rgb(10, 9, 18) 100%)",
          }}
        />
      )}
      <div
        className={cn(
          "absolute inset-x-0 top-0 overflow-hidden",
          manage ? "bottom-10" : "bottom-0"
        )}
      >
        <div
          ref={containerRef}
          className="uk-desktop absolute inset-0"
          style={{ zIndex: appFocused ? 40 : 5, pointerEvents: "none" }}
        />

        {consoleOpen && (
          <ConsoleWindow
            vm={consoleVm}
            live={bootLive}
            booted={booted}
            focused={focusTarget === "console"}
            onActivate={() => activateHost("console")}
            raiseKey={consoleRaise}
            onClose={() => {
              setConsoleOpen(false)
              setConsoleVm(null)
              setBooted(false)
            }}
          />
        )}

        {monitorVm && (
          <SystemMonitor
            vm={monitorVm}
            bootSeconds={bootSeconds}
            focused={focusTarget === "monitor"}
            onActivate={() => activateHost("monitor")}
            raiseKey={monitorRaise}
            onClose={() => setMonitorVm(null)}
          />
        )}

        {logVm && (
          <KernelLog
            vm={logVm}
            focused={focusTarget === "kernlog"}
            onActivate={() => activateHost("kernlog")}
            raiseKey={logRaise}
            onClose={() => setLogVm(null)}
          />
        )}

        {portsVm && (
          <PortMap
            vm={portsVm}
            mapped={mappedPorts}
            onToggle={togglePort}
            focused={focusTarget === "ports"}
            onActivate={() => activateHost("ports")}
            raiseKey={portsRaise}
            onClose={() => setPortsVm(null)}
          />
        )}

        {phase === "idle" && (
          <>
            <div className="bg-background/50 absolute inset-0 z-20 backdrop-blur-[1px]" />
            <div className="absolute inset-0 z-30 grid place-items-center overflow-auto p-6">
              <LaunchSettings
                options={launchOpts}
                multiCpu={multiCpu}
                wisp={wisp}
                wispPlaceholder={DEFAULT_WISP}
                onChange={updateLaunch}
                onWispChange={updateWisp}
                onStart={() => void start()}
                onResetDisk={() => resetDisk()}
              />
            </div>
          </>
        )}

        {phase === "error" && (
          <div className="bg-card/95 absolute inset-0 z-30 grid place-items-center p-6">
            <div className="border-border bg-card w-full max-w-md rounded-lg border p-4 text-center shadow-sm">
              <div className="bg-muted text-primary mx-auto mb-3 grid size-9 place-items-center rounded-md border">
                <CircleAlert className="size-4" />
              </div>
              <p className="text-sm font-medium">启动失败</p>
              <p className="text-muted-foreground mt-1 text-xs break-words">{error}</p>
              <Button className="mt-4" size="sm" onClick={() => void start()}>
                <RotateCcw className="size-3.5" />
                重试
              </Button>
            </div>
          </div>
        )}
        {phase === "exited" && (
          <div className="bg-card/95 absolute inset-0 z-30 grid place-items-center p-6">
            <div className="border-border bg-card flex w-full max-w-xs flex-col items-center gap-3 rounded-lg border p-5 text-center">
              <p className="text-muted-foreground text-xs">已停止</p>
              <TooltipHint content="开机">
                <Button
                  size="icon"
                  className="size-12 rounded-full"
                  aria-label="开机"
                  onClick={() => void start()}
                >
                  <Power className="size-5" />
                </Button>
              </TooltipHint>
            </div>
          </div>
        )}
      </div>

      {manage && (
        <div
          data-dock="1"
          className="absolute inset-x-0 bottom-0 z-40 flex h-10 items-center gap-1 overflow-x-auto border-t border-white/10 bg-black/25 px-2 backdrop-blur-xl"
        >
          {LAUNCHERS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-app={item.id}
              onClick={() =>
                item.action === "monitor"
                  ? openMonitor()
                  : item.action === "kernlog"
                    ? openLog()
                    : item.action === "ports"
                      ? openPorts()
                      : launch()
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
            >
              <item.icon className="size-4" />
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Terminal className="size-4" />
            运行
          </button>

          {(consoleOpen || monitorVm || logVm || portsVm || windows.length > 0) && (
            <div className="mx-0.5 h-6 w-px shrink-0 bg-white/15" />
          )}

          {consoleOpen && (
            <button
              type="button"
              onClick={focusConsole}
              className="inline-flex h-8 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] text-white transition-colors hover:bg-white/15"
            >
              <SquareTerminal className="size-3 shrink-0" />
              <span className="truncate">终端</span>
              <span
                role="button"
                aria-label="关闭窗口"
                className="-mr-1 grid size-4 shrink-0 place-items-center rounded text-white/60 transition-colors hover:bg-white/15 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation()
                  setConsoleOpen(false)
                  setConsoleVm(null)
                  setBooted(false)
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          )}

          {monitorVm && (
            <button
              type="button"
              onClick={focusMonitor}
              className="inline-flex h-8 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] text-white transition-colors hover:bg-white/15"
            >
              <Activity className="size-3 shrink-0" />
              <span className="truncate">系统监控</span>
              <span
                role="button"
                aria-label="关闭窗口"
                className="-mr-1 grid size-4 shrink-0 place-items-center rounded text-white/60 transition-colors hover:bg-white/15 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation()
                  setMonitorVm(null)
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          )}

          {logVm && (
            <button
              type="button"
              onClick={focusLog}
              className="inline-flex h-8 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] text-white transition-colors hover:bg-white/15"
            >
              <ScrollText className="size-3 shrink-0" />
              <span className="truncate">内核日志</span>
              <span
                role="button"
                aria-label="关闭窗口"
                className="-mr-1 grid size-4 shrink-0 place-items-center rounded text-white/60 transition-colors hover:bg-white/15 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation()
                  setLogVm(null)
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          )}

          {portsVm && (
            <button
              type="button"
              onClick={focusPorts}
              className="inline-flex h-8 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-[11px] text-white transition-colors hover:bg-white/15"
            >
              <Network className="size-3 shrink-0" />
              <span className="truncate">端口映射</span>
              <span
                role="button"
                aria-label="关闭窗口"
                className="-mr-1 grid size-4 shrink-0 place-items-center rounded text-white/60 transition-colors hover:bg-white/15 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation()
                  setPortsVm(null)
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          )}

          {windows.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => (entry.minimized ? entry.restore() : entry.raise())}
              className={cn(
                "inline-flex h-8 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] transition-colors hover:bg-white/15",
                entry.focused ? "bg-white/10 text-white" : "text-white/60",
                entry.minimized && "opacity-60"
              )}
            >
              <PlugZap className="size-3 shrink-0" />
              <span className="truncate">{entry.title || entry.appId || "窗口"}</span>
              <span
                role="button"
                aria-label="关闭窗口"
                className="-mr-1 grid size-4 shrink-0 place-items-center rounded text-white/60 transition-colors hover:bg-white/15 hover:text-white"
                onClick={(event) => {
                  event.stopPropagation()
                  entry.close()
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          ))}

          <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">
            <TooltipHint content={kernelLabel}>
              <span role="img" aria-label={kernelLabel} className="inline-flex size-5 items-center justify-center">
                {busy ? (
                  <Loader2 className="size-3.5 animate-spin text-white/60" />
                ) : (
                  <DebianIcon className={cn("size-3.5", kernelTone)} />
                )}
              </span>
            </TooltipHint>
            {stats && (
              <TooltipHint content={`${stats.cpus} vCPU · ${shortUptime(stats.uptimeMs)}`}>
                <span className="text-[11px] tabular-nums text-white/60">
                  {stats.cpus} vCPU
                </span>
              </TooltipHint>
            )}
            <TooltipHint
              content={
                net === "disabled"
                  ? netLabel
                  : `${netLabel}\n${wisp}${netNote ? `\n${netNote}` : ""}`
              }
            >
              <span role="img" aria-label={netLabel} className="inline-flex size-5 items-center justify-center">
                <EthernetPort className={cn("size-3.5", netTone)} />
              </span>
            </TooltipHint>
            <span className="px-1 text-[11px] tabular-nums text-white/70">{clock}</span>
            <button
              type="button"
              aria-label="设置"
              className="grid size-7 place-items-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings2 className="size-3.5" />
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="电源"
                  className="grid size-7 place-items-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Power className="size-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                {manage ? (
                  <>
                    <DropdownMenuItem onClick={() => void restart()}>
                      <RotateCcw className="size-3.5" />
                      重启
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void stop()}>
                      <Power className="size-3.5" />
                      停止
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem disabled={busy} onClick={() => void start()}>
                    <Play className="size-3.5" />
                    启动桌面
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>桌面设置</DialogTitle>
            <DialogDescription>修改后重启桌面生效。</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="wisp-url">WISP 服务器</Label>
            <Input
              id="wisp-url"
              value={wispDraft}
              spellCheck={false}
              onChange={(event) => setWispDraft(event.target.value)}
              placeholder={DEFAULT_WISP}
            />
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              默认使用公共 WISP <span className="font-mono">wss://anura.pro</span>。它是第三方服务，
              可能随时失效或限速；正式环境建议自建 WISP 并填入地址。留空恢复默认。
            </p>
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              镜像优先使用 <span className="font-mono">public/distros/debian.erofs</span>：
              运行 <span className="font-mono">npm run fetch:distro</span> 下载到本地后即可完全离线启动。
            </p>
            <div className="bg-muted/50 flex items-center gap-2 rounded-md border p-2 text-[11px]">
              <Minus className="size-3.5 shrink-0" />
              <span className="text-muted-foreground">
                当前：<span className="font-mono break-all">{wisp}</span>
              </span>
            </div>
            <div className="flex items-start justify-between gap-3 rounded-md border p-2">
              <div className="min-w-0">
                <p className="text-xs font-medium">持久数据盘</p>
                <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
                  安装的应用与 /data 变更保存在浏览器 IndexedDB，重启后直接可用；清空后回到初始 Debian。
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={manage || resetting}
                onClick={() => setResetOpen(true)}
              >
                清空
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setSettingsOpen(false)}>
              取消
            </Button>
            <Button size="sm" onClick={saveWisp}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>运行图形应用</DialogTitle>
            <DialogDescription>
              命令会以 <span className="font-mono">wland &lt;command&gt;</span> 形式在 guest 中执行；应用需已在 guest 内安装（可在终端里 apt-get install）。
            </DialogDescription>
          </DialogHeader>
          <Input
            value={commandDraft}
            spellCheck={false}
            placeholder="例如已安装的图形应用命令"
            onChange={(event) => setCommandDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") runCommand()
            }}
          />
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCommandOpen(false)}>
              取消
            </Button>
            <Button size="sm" disabled={!commandDraft.trim()} onClick={runCommand}>
              运行
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>清空持久数据盘？</DialogTitle>
            <DialogDescription>
              安装的应用、/data 与系统改动都会被删除，下次启动回到初始 Debian。
            </DialogDescription>
          </DialogHeader>
          <div className="border-destructive/30 bg-destructive/5 text-destructive flex items-start gap-2 rounded-md border p-2 text-[11px]">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>此操作不可撤销；桌面会先停止，再清空 IndexedDB 中的数据盘。</span>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setResetOpen(false)}>
              取消
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-red-600/40 text-red-600 hover:bg-red-600/10 dark:text-red-400"
              disabled={resetting}
              onClick={() => void resetDisk()}
            >
              {resetting ? "正在清空…" : "清空数据盘"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
































