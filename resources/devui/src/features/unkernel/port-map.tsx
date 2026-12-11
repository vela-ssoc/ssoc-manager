import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Minus, Network, RefreshCw, X } from "lucide-react"

import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

import type { KernelHandle } from "unkernel/web"

import { nextHostZ } from "./host-layer"
import { mappedUrl } from "./port-bridge"
import { listListeners, type GuestListener } from "./ports"

const MIN_WIDTH = 420
const MIN_HEIGHT = 240
const BAR_HEIGHT = 30

const RESIZE_HANDLES = [
  { dir: "n", className: "top-0 right-2 left-2 h-1.5 cursor-ns-resize" },
  { dir: "s", className: "right-2 bottom-0 left-2 h-1.5 cursor-ns-resize" },
  { dir: "w", className: "top-2 bottom-2 left-0 w-1.5 cursor-ew-resize" },
  { dir: "e", className: "top-2 right-0 bottom-2 w-1.5 cursor-ew-resize" },
  { dir: "nw", className: "top-0 left-0 size-3 cursor-nwse-resize" },
  { dir: "ne", className: "top-0 right-0 size-3 cursor-nesw-resize" },
  { dir: "sw", className: "bottom-0 left-0 size-3 cursor-nesw-resize" },
  { dir: "se", className: "right-0 bottom-0 size-3 cursor-nwse-resize" },
]

export function PortMap({
  vm,
  mapped,
  onToggle,
  focused = true,
  onClose,
  onActivate,
  raiseKey = 0,
}: {
  vm: KernelHandle
  mapped: number[]
  onToggle: (port: number, enabled: boolean) => void
  focused?: boolean
  onClose: () => void
  onActivate?: () => void
  raiseKey?: number
}) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [position, setPosition] = useState({ x: 96, y: 64 })
  const [size, setSize] = useState({ width: 760, height: 440 })
  const [minimized, setMinimized] = useState(false)
  const [maximized, setMaximized] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const [z, setZ] = useState(() => nextHostZ())
  const [listeners, setListeners] = useState<GuestListener[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const parent = frameRef.current?.parentElement
    if (!parent) return
    const width = Math.min(760, Math.max(MIN_WIDTH, parent.clientWidth - 96))
    const height = Math.min(440, Math.max(MIN_HEIGHT, parent.clientHeight - 96))
    setSize({ width, height })
    setPosition({
      x: Math.max(0, Math.round((parent.clientWidth - width) / 2)),
      y: Math.max(0, Math.round((parent.clientHeight - height) / 2)),
    })
  }, [])

  useEffect(() => {
    if (raiseKey > 0) setZ(nextHostZ())
  }, [raiseKey])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await listListeners(vm)
      setListeners(result)
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLoading(false)
    }
  }, [vm])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 3000)
    return () => window.clearInterval(timer)
  }, [load])

  const focus = () => {
    setZ(nextHostZ())
    onActivate?.()
  }

  const toggleMaximize = () => {
    const parent = frameRef.current?.parentElement
    if (!parent) return
    if (maximized) {
      setPosition({ x: maximized.x, y: maximized.y })
      setSize({ width: maximized.width, height: maximized.height })
      setMaximized(null)
      return
    }
    setMaximized({ x: position.x, y: position.y, width: size.width, height: size.height })
    setPosition({ x: 0, y: 0 })
    setSize({ width: parent.clientWidth, height: parent.clientHeight })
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
    setMaximized(null)

    const move = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX
      const dy = moveEvent.clientY - startY
      let { x, y, width, height } = start

      if (dir.includes("e")) {
        width = Math.max(MIN_WIDTH, Math.min(start.width + dx, maxWidth - start.x))
      }
      if (dir.includes("s")) {
        height = Math.max(MIN_HEIGHT, Math.min(start.height + dy, maxHeight - start.y))
      }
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

  return (
    <div
      ref={frameRef}
      data-port-map-window="1"
      className="bg-card text-card-foreground absolute flex flex-col overflow-hidden rounded-md border shadow-lg shadow-black/20 backdrop-blur-xl"
      style={{
        left: position.x,
        top: position.y,
        zIndex: z,
        width: minimized ? 320 : size.width,
        height: minimized ? BAR_HEIGHT : size.height,
        maxWidth: "calc(100% - 16px)",
        maxHeight: "calc(100% - 16px)",
        opacity: focused ? 0.9 : 0.7,
        transition: "opacity 160ms ease",
      }}
      onPointerDown={focus}
    >
      {!minimized &&
        RESIZE_HANDLES.map((handle) => (
          <span
            key={handle.dir}
            role="presentation"
            className={cn("absolute z-20", handle.className)}
            onPointerDown={beginResize(handle.dir)}
          />
        ))}
      <div
        className="bg-muted/60 flex h-[30px] shrink-0 cursor-default items-center gap-1.5 border-b px-2.5 select-none"
        onDoubleClick={toggleMaximize}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          const start = { x: position.x, y: position.y }
          const startX = event.clientX
          const startY = event.clientY
          const move = (moveEvent: PointerEvent) => {
            if (maximized) return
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
        <Network className="text-muted-foreground size-3.5" />
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px] font-medium">
          端口映射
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

      {!minimized && (
        <>
          <div className="flex h-8 shrink-0 items-center gap-2 border-b px-2">
            <span className="text-muted-foreground text-[11px]">监听端口</span>
            <span className="text-muted-foreground text-[10px] tabular-nums">{listeners.length}</span>
            <span className="text-muted-foreground ml-auto text-[10px]">HTTP</span>
            <button
              type="button"
              aria-label="刷新"
              className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
              onClick={() => void load()}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-auto px-2 py-1">
            {error && <p className="text-red-600 dark:text-red-400 break-all text-[11px]">{error}</p>}
            {!error && listeners.length === 0 && (
              <p className="text-muted-foreground px-1 py-3 text-[11px]">没有监听的 TCP 端口</p>
            )}
            {listeners.length > 0 && (
              <table className="w-full table-fixed text-[11px]">
                <thead className="text-muted-foreground text-[10px]">
                  <tr className="border-b">
                    <th className="w-16 px-1 py-1 text-left font-normal">端口</th>
                    <th className="px-1 py-1 text-left font-normal">进程</th>
                    <th className="w-28 px-1 py-1 text-left font-normal">监听地址</th>
                    <th className="w-40 px-1 py-1 text-left font-normal">访问</th>
                    <th className="w-14 px-1 py-1 text-right font-normal">映射</th>
                  </tr>
                </thead>
                <tbody>
                  {listeners.map((listener) => {
                    const enabled = mapped.includes(listener.port)
                    return (
                      <tr key={listener.port} className="hover:bg-accent/40 border-b last:border-0">
                        <td className="px-1 py-1 font-mono tabular-nums">{listener.port}</td>
                        <td className="text-muted-foreground truncate px-1 py-1">
                          {listener.process || "-"}
                          {listener.pid ? <span className="text-muted-foreground/70"> ({listener.pid})</span> : null}
                        </td>
                        <td className="text-muted-foreground truncate px-1 py-1 font-mono">{listener.address}</td>
                        <td className="truncate px-1 py-1">
                          {enabled ? (
                            <a
                              href={mappedUrl(listener.port)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-primary font-mono hover:underline"
                            >
                              /uk/{listener.port}/
                            </a>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="px-1 py-1 text-right">
                          <Switch
                            checked={enabled}
                            onCheckedChange={(value) => onToggle(listener.port, value)}
                            label={`映射端口 ${listener.port}`}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="text-muted-foreground shrink-0 border-t px-2 py-1.5 text-[10px] leading-relaxed">
            {window.isSecureContext
              ? "映射通过 Service Worker 转发，只支持 HTTP；需要保持本页面打开。"
              : "Service Worker 需要 HTTPS 或 localhost，当前页面为 HTTP，映射不可用。"}
          </div>
        </>
      )}
    </div>
  )
}
