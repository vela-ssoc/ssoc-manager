import { useCallback, useEffect, useRef, useState } from "react"
import {
  Activity,
  Cpu,
  EthernetPort,
  HardDrive,
  Layers,
  Minus,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/features/broker/types"

import type { KernelHandle } from "unkernel/web"

import { nextHostZ } from "./host-layer"

const MIN_WIDTH = 720
const MIN_HEIGHT = 440
const BAR = 30

const HANDLES = [
  { dir: "n", className: "top-0 right-2 left-2 h-1.5 cursor-ns-resize" },
  { dir: "s", className: "right-2 bottom-0 left-2 h-1.5 cursor-ns-resize" },
  { dir: "w", className: "top-2 bottom-2 left-0 w-1.5 cursor-ew-resize" },
  { dir: "e", className: "top-2 right-0 bottom-2 w-1.5 cursor-ew-resize" },
  { dir: "nw", className: "top-0 left-0 size-3 cursor-nwse-resize" },
  { dir: "ne", className: "top-0 right-0 size-3 cursor-nesw-resize" },
  { dir: "sw", className: "bottom-0 left-0 size-3 cursor-nesw-resize" },
  { dir: "se", className: "right-0 bottom-0 size-3 cursor-nwse-resize" },
]

const SCRIPT = [
  "printf '@@cpu\\n'; head -n1 /proc/stat",
  "printf '@@load\\n'; cat /proc/loadavg",
  "printf '@@mem\\n'; grep -E '^(MemTotal|MemAvailable|Buffers|Cached|SwapTotal|SwapFree):' /proc/meminfo",
  "printf '@@net\\n'; cat /proc/net/dev",
  "printf '@@df\\n'; df -k / /data 2>/dev/null",
  "printf '@@ps\\n'; ps -eo pid,user,comm,pcpu,pmem,rss --no-headers --sort=-pcpu | head -n 12",
  "printf '@@end\\n'",
].join("; ")

interface ProcRow {
  pid: string
  user: string
  comm: string
  cpu: number
  mem: number
  rss: number
}

interface Snapshot {
  cpuUsage: number
  load: string
  tasks: string
  memTotal: number
  memAvailable: number
  memCached: number
  swapTotal: number
  swapFree: number
  iface: string
  rxRate: number
  txRate: number
  rxTotal: number
  txTotal: number
  readRate: number
  writeRate: number
  df: Array<{ mount: string; size: number; used: number }>
  procs: ProcRow[]
  cpus: number
  uptimeMs: number
  jitCompiled: number
  jitLive: number
  jitCompileMs: number
}

function shortUptime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(total / 86400)
  const h = Math.floor((total % 86400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (d > 0) return `${d} 天 ${h} 小时`
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分 ${s} 秒`
  return `${s} 秒`
}

function sections(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  let current = ""
  for (const line of text.split("\n")) {
    const marker = /^@@(\w+)$/.exec(line.trim())
    if (marker) {
      current = marker[1]
      out[current] = []
      continue
    }
    if (current && line.trim()) out[current].push(line)
  }
  return out
}

function parseMem(lines: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const line of lines) {
    const match = /^(\w+):\s+(\d+)/.exec(line)
    if (match) out[match[1]] = Number(match[2]) * 1024
  }
  return out
}

function Bar({ ratio, tone = "bg-primary" }: { ratio: number; tone?: string }) {
  return (
    <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
      <div
        className={cn("h-full rounded-full transition-[width] duration-500", tone)}
        style={{ width: `${Math.max(0, Math.min(100, ratio * 100))}%` }}
      />
    </div>
  )
}

function Card({
  icon: Icon,
  title,
  right,
  children,
}: {
  icon: typeof Cpu
  title: string
  right?: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-card flex min-w-0 flex-col gap-2 rounded-md border p-3">
      <header className="flex items-center gap-2">
        <Icon className="text-muted-foreground size-3.5 shrink-0" />
        <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          {title}
        </span>
        {right && <span className="text-muted-foreground ml-auto text-[10px]">{right}</span>}
      </header>
      {children}
    </section>
  )
}

function Metric({ value, unit, label }: { value: string; unit?: string; label?: string }) {
  return (
    <div className="flex items-baseline gap-1">
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      {unit && <span className="text-muted-foreground text-[11px]">{unit}</span>}
      {label && <span className="text-muted-foreground text-[10px]">{label}</span>}
    </div>
  )
}

export function SystemMonitor({
  vm,
  bootSeconds,
  focused = true,
  onClose,
  onActivate,
  raiseKey = 0,
}: {
  vm: KernelHandle
  bootSeconds?: number
  focused?: boolean
  onClose: () => void
  onActivate?: () => void
  raiseKey?: number
}) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState({ x: 72, y: 60 })
  const [size, setSize] = useState({ width: 900, height: 600 })
  const [minimized, setMinimized] = useState(false)
  const [z, setZ] = useState(() => nextHostZ())
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const prev = useRef<{ cpuBusy: number; cpuTotal: number; rx: number; tx: number; at: number; read: number; write: number } | null>(null)
  const busy = useRef(false)

  const poll = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      const { stdout } = await vm.exec("sh", ["-c", SCRIPT])
      const now = performance.now()
      const parts = sections(stdout)

      let cpuBusy = 0
      let cpuTotal = 0
      const cpuLine = (parts.cpu ?? [])[0] ?? ""
      const cpuFields = cpuLine.trim().split(/\s+/).slice(1).map(Number)
      if (cpuFields.length >= 4) {
        const idle = cpuFields[3] + (cpuFields[4] ?? 0)
        cpuTotal = cpuFields.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0)
        cpuBusy = cpuTotal - idle
      }

      const loadParts = ((parts.load ?? [])[0] ?? "").trim().split(/\s+/)
      const load = loadParts.slice(0, 3).join(" / ")
      const tasks = loadParts[3] ? loadParts[3].replace("/", " / ") : "-"

      const mem = parseMem(parts.mem ?? [])
      const memTotal = mem.MemTotal ?? 0
      const memAvailable = mem.MemAvailable ?? 0
      const memCached = (mem.Cached ?? 0) + (mem.Buffers ?? 0)
      const swapTotal = mem.SwapTotal ?? 0
      const swapFree = mem.SwapFree ?? 0

      let iface = ""
      let rxTotal = 0
      let txTotal = 0
      for (const line of parts.net ?? []) {
        const match = /^\s*([^:]+):\s*(.*)$/.exec(line)
        if (!match) continue
        const name = match[1].trim()
        if (name === "lo") continue
        const fields = match[2].trim().split(/\s+/).map(Number)
        iface = name
        rxTotal = fields[0] ?? 0
        txTotal = fields[8] ?? 0
        break
      }

      const df = (parts.df ?? [])
        .slice(1)
        .map((line) => {
          const cols = line.trim().split(/\s+/)
          if (cols.length < 6) return null
          return {
            mount: cols[5],
            size: Number(cols[1]) * 1024,
            used: Number(cols[2]) * 1024,
          }
        })
        .filter((row): row is { mount: string; size: number; used: number } => Boolean(row))

      const procs = (parts.ps ?? []).map((line) => {
        const cols = line.trim().split(/\s+/)
        if (cols.length < 6) return null
        return {
          pid: cols[0],
          user: cols[1],
          comm: cols[2],
          cpu: Number(cols[3]),
          mem: Number(cols[4]),
          rss: Number(cols[5]) * 1024,
        }
      }).filter((row): row is ProcRow => Boolean(row))

      const stats = vm.stats()
      const previous = prev.current
      const dt = previous ? Math.max(0.5, (now - previous.at) / 1000) : 1
      const cpuUsage = previous && cpuTotal > previous.cpuTotal
        ? ((cpuBusy - previous.cpuBusy) / (cpuTotal - previous.cpuTotal)) * 100
        : 0
      const rxRate = previous ? Math.max(0, (rxTotal - previous.rx) / dt) : 0
      const txRate = previous ? Math.max(0, (txTotal - previous.tx) / dt) : 0
      const readRate = previous ? Math.max(0, (stats.block.bytesRead - previous.read) / dt) : 0
      const writeRate = previous ? Math.max(0, (stats.block.bytesWritten - previous.write) / dt) : 0

      prev.current = {
        cpuBusy,
        cpuTotal,
        rx: rxTotal,
        tx: txTotal,
        at: now,
        read: stats.block.bytesRead,
        write: stats.block.bytesWritten,
      }

      setSnap({
        cpuUsage: Math.max(0, Math.min(100, cpuUsage)),
        load,
        tasks,
        memTotal,
        memAvailable,
        memCached,
        swapTotal,
        swapFree,
        iface,
        rxRate,
        txRate,
        rxTotal,
        txTotal,
        readRate,
        writeRate,
        df,
        procs,
        cpus: stats.cpus,
        uptimeMs: stats.uptimeMs,
        jitCompiled: stats.jit.compiled,
        jitLive: stats.jit.live,
        jitCompileMs: Math.round(stats.jit.compileMs),
      })
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      busy.current = false
    }
  }, [vm])

  useEffect(() => {
    if (raiseKey > 0) setZ(nextHostZ())
  }, [raiseKey])

  useEffect(() => {
    void poll()
    const timer = window.setInterval(() => void poll(), 2000)
    return () => window.clearInterval(timer)
  }, [poll])

  const focus = () => {
    setZ(nextHostZ())
    onActivate?.()
  }

  const beginResize = (dir: string) => (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const parent = frameRef.current?.parentElement
    const maxWidth = parent?.clientWidth ?? 1600
    const maxHeight = parent?.clientHeight ?? 1000
    const start = { x: position.x, y: position.y, width: size.width, height: size.height }
    const startX = event.clientX
    const startY = event.clientY

    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX
      const dy = moveEvent.clientY - startY
      let { x, y, width, height } = start
      if (dir.includes("e")) width = Math.max(MIN_WIDTH, Math.min(start.width + dx, maxWidth - start.x))
      if (dir.includes("s")) height = Math.max(MIN_HEIGHT, Math.min(start.height + dy, maxHeight - start.y))
      if (dir.includes("w")) {
        const lowest = Math.max(0, start.x + start.width - maxWidth)
        x = Math.max(lowest, Math.min(start.x + dx, start.x + start.width - MIN_WIDTH))
        width = start.width + (start.x - x)
      }
      if (dir.includes("n")) {
        const highest = Math.max(0, start.y + start.height - maxHeight)
        y = Math.max(highest, Math.min(start.y + dy, start.y + start.height - MIN_HEIGHT))
        height = start.height + (start.y - y)
      }
      setPosition({ x, y })
      setSize({ width, height })
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  const usedMem = snap ? Math.max(0, snap.memTotal - snap.memAvailable) : 0
  const dataDf = snap?.df.find((row) => row.mount === "/data")
  const rootDf = snap?.df.find((row) => row.mount !== "/data" && row.mount !== "/dev/shm")

  return (
    <div
      ref={frameRef}
      data-monitor-window="1"
      className="bg-card text-card-foreground absolute flex flex-col overflow-hidden rounded-md border shadow-lg shadow-black/20 backdrop-blur-xl"
      style={{
        left: position.x,
        top: position.y,
        zIndex: z,
        width: minimized ? 320 : size.width,
        height: minimized ? BAR : size.height,
        maxWidth: "calc(100% - 16px)",
        maxHeight: "calc(100% - 16px)",
        opacity: focused ? 0.9 : 0.7,
        transition: "opacity 160ms ease",
      }}
      onPointerDown={focus}
    >
      {!minimized &&
        HANDLES.map((handle) => (
          <span
            key={handle.dir}
            role="presentation"
            className={cn("absolute z-20", handle.className)}
            onPointerDown={beginResize(handle.dir)}
          />
        ))}
      <div
        className="bg-muted/60 flex h-[30px] shrink-0 items-center gap-1.5 border-b px-2.5 select-none"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          const start = { x: position.x, y: position.y }
          const startX = event.clientX
          const startY = event.clientY
          const move = (moveEvent: PointerEvent) => {
            setPosition({
              x: Math.max(0, start.x + moveEvent.clientX - startX),
              y: Math.max(0, start.y + moveEvent.clientY - startY),
            })
          }
          const up = () => {
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", up)
          }
          window.addEventListener("pointermove", move)
          window.addEventListener("pointerup", up)
        }}
      >
        <Activity className="text-muted-foreground size-3.5" />
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px] font-medium">
          系统监控
        </span>
        <button
          type="button"
          aria-label={minimized ? "还原" : "最小化"}
          className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setMinimized((value) => !value)}
        >
          <Minus className="size-3" />
        </button>
        <button
          type="button"
          aria-label="关闭"
          className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onClose}
        >
          <X className="size-3" />
        </button>
      </div>

      <div className={cn("min-h-0 flex-1 overflow-auto p-3", minimized && "hidden")}>
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <span className="flex items-center gap-1.5">
            <span className="size-1.5 rounded-full bg-green-500" />
            运行中
          </span>
          {snap && (
            <>
              <span className="text-muted-foreground">up {shortUptime(snap.uptimeMs)}</span>
              <span className="text-muted-foreground">{snap.cpus} vCPU</span>
              <span className="text-muted-foreground">
                {snap.memTotal ? `${(snap.memTotal / 1024 ** 3).toFixed(1)} GiB` : ""}
              </span>
              {typeof bootSeconds === "number" && (
                <span className="text-muted-foreground">booted in {bootSeconds.toFixed(2)} s</span>
              )}
            </>
          )}
          {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
        </div>

        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <Card icon={Cpu} title="CPU" right={snap ? `${snap.cpus} vCPU` : ""}>
            <Metric value={snap ? snap.cpuUsage.toFixed(1) : "-"} unit="% busy" />
            <Bar ratio={(snap?.cpuUsage ?? 0) / 100} />
            <div className="text-muted-foreground flex justify-between text-[10px]">
              <span>load {snap?.load ?? "-"}</span>
              <span>tasks {snap?.tasks ?? "-"}</span>
            </div>
          </Card>

          <Card icon={Layers} title="内存" right={snap ? `${(snap.memTotal / 1024 ** 3).toFixed(1)} GiB` : ""}>
            <Metric value={snap ? formatBytes(usedMem) : "-"} label="已用" />
            <Bar ratio={snap && snap.memTotal ? usedMem / snap.memTotal : 0} />
            <div className="text-muted-foreground flex justify-between text-[10px]">
              <span>可用 {snap ? formatBytes(snap.memAvailable) : "-"}</span>
              <span>缓存 {snap ? formatBytes(snap.memCached) : "-"}</span>
              <span>
                交换{" "}
                {snap && snap.swapTotal
                  ? formatBytes(snap.swapTotal - snap.swapFree)
                  : "未启用"}
              </span>
            </div>
          </Card>

          <Card icon={HardDrive} title="磁盘" right="浏览器持久盘">
            <div className="flex gap-4">
              <div>
                <Metric value={snap ? `${formatBytes(snap.readRate)}/s` : "-"} label="读" />
              </div>
              <div>
                <Metric value={snap ? `${formatBytes(snap.writeRate)}/s` : "-"} label="写" />
              </div>
            </div>
            <div className="space-y-1.5">
              {[
                { label: "/data", row: dataDf },
                { label: "/", row: rootDf },
              ].map(({ label, row }) => (
                <div key={label} className="space-y-1">
                  <div className="text-muted-foreground flex justify-between text-[10px]">
                    <span className="font-mono">{label}</span>
                    <span>
                      {row ? `${formatBytes(row.used)} / ${formatBytes(row.size)}` : "-"}
                    </span>
                  </div>
                  <Bar ratio={row && row.size ? row.used / row.size : 0} />
                </div>
              ))}
            </div>
          </Card>

          <Card icon={EthernetPort} title="网络" right={snap?.iface || "无网卡"}>
            <div className="flex gap-4">
              <Metric value={snap ? `${formatBytes(snap.rxRate)}/s` : "-"} label="↓" />
              <Metric value={snap ? `${formatBytes(snap.txRate)}/s` : "-"} label="↑" />
            </div>
            <div className="text-muted-foreground flex justify-between text-[10px]">
              <span>收 {snap ? formatBytes(snap.rxTotal) : "-"}</span>
              <span>发 {snap ? formatBytes(snap.txTotal) : "-"}</span>
            </div>
          </Card>

          <Card icon={Activity} title="模拟器" right="aarch64 · wasm">
            <Metric value={snap ? String(snap.jitCompiled) : "-"} label="blocks compiled" />
            <div className="text-muted-foreground flex justify-between text-[10px]">
              <span>live {snap?.jitLive ?? "-"}</span>
              <span>compiling {snap ? `${snap.jitCompileMs} ms` : "-"}</span>
            </div>
          </Card>


        </div>

        <section className="bg-card mt-2 overflow-hidden rounded-md border">
          <header className="text-muted-foreground flex items-center gap-2 border-b px-3 py-2 text-[11px]">
            <Cpu className="size-3.5" />
            <span className="font-medium tracking-wide uppercase">进程</span>
            <span className="ml-auto text-[10px]">{snap?.procs.length ?? 0} 个</span>
          </header>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-muted-foreground text-left text-[10px]">
                <th className="px-3 py-1.5 font-medium">进程</th>
                <th className="px-2 py-1.5 text-right font-medium">PID</th>
                <th className="px-2 py-1.5 text-right font-medium">CPU</th>
                <th className="px-2 py-1.5 text-right font-medium">内存</th>
                <th className="px-3 py-1.5 text-right font-medium">RSS</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {(snap?.procs ?? []).map((row) => (
                <tr key={`${row.pid}-${row.comm}`} className="hover:bg-accent/40 border-t">
                  <td className="max-w-0 truncate px-3 py-1">{row.comm}</td>
                  <td className="text-muted-foreground px-2 py-1 text-right tabular-nums">{row.pid}</td>
                  <td className="px-2 py-1 text-right tabular-nums">{row.cpu.toFixed(1)}%</td>
                  <td className="px-2 py-1 text-right tabular-nums">{row.mem.toFixed(1)}%</td>
                  <td className="px-3 py-1 text-right tabular-nums">{formatBytes(row.rss)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}


