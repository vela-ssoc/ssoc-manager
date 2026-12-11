import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Minus, RefreshCw, ScrollText, Search, X } from "lucide-react"

import { cn } from "@/lib/utils"

import type { KernelHandle } from "unkernel/web"

import { nextHostZ } from "./host-layer"

const MIN_WIDTH = 360
const MIN_HEIGHT = 220
const BAR_HEIGHT = 30
const MAX_LINES = 2000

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

function lineTone(line: string): string {
  if (/\b(error|failed|failure|panic|oops|bug|fault|denied|refused)\b/i.test(line)) {
    return "text-red-600 dark:text-red-400"
  }
  if (/\bwarn(ing)?\b/i.test(line)) return "text-amber-600 dark:text-amber-400"
  return ""
}

export function KernelLog({
  vm,
  focused = true,
  onClose,
  onActivate,
  raiseKey = 0,
}: {
  vm: KernelHandle
  focused?: boolean
  onClose: () => void
  onActivate?: () => void
  raiseKey?: number
}) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef(true)
  const [position, setPosition] = useState({ x: 88, y: 56 })
  const [size, setSize] = useState({ width: 760, height: 480 })
  const [minimized, setMinimized] = useState(false)
  const [maximized, setMaximized] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const [z, setZ] = useState(() => nextHostZ())
  const [lines, setLines] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [auto, setAuto] = useState(true)
  const [filter, setFilter] = useState("")

  useEffect(() => {
    const parent = frameRef.current?.parentElement
    if (!parent) return
    const width = Math.min(760, Math.max(MIN_WIDTH, parent.clientWidth - 96))
    const height = Math.min(480, Math.max(MIN_HEIGHT, parent.clientHeight - 96))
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
      const result = await vm.exec("sh", ["-c", "dmesg"])
      const stdout = result.stdout.trim()
      const stderr = result.stderr.trim()
      if (!stdout && (result.exitCode !== 0 || stderr)) {
        setError(stderr || `dmesg 退出码 ${result.exitCode ?? result.signal}`)
        setLines([])
      } else {
        setError(null)
        setLines(stdout ? stdout.split("\n").slice(-MAX_LINES) : [])
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLoading(false)
    }
  }, [vm])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!auto) return
    const timer = window.setInterval(() => void load(), 3000)
    return () => window.clearInterval(timer)
  }, [auto, load])

  const query = filter.trim().toLowerCase()
  const visible = query ? lines.filter((line) => line.toLowerCase().includes(query)) : lines

  useEffect(() => {
    const element = scrollRef.current
    if (!element || !stickRef.current) return
    element.scrollTop = element.scrollHeight
  }, [visible])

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
      data-kernel-log-window="1"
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
        <ScrollText className="text-muted-foreground size-3.5" />
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px] font-medium">
          内核日志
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
            <Search className="text-muted-foreground size-3.5 shrink-0" />
            <input
              value={filter}
              spellCheck={false}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="过滤日志"
              className="placeholder:text-muted-foreground min-w-0 flex-1 bg-transparent text-[11px] outline-none"
            />
            <span className="text-muted-foreground text-[10px] tabular-nums">{visible.length}</span>
            <button
              type="button"
              className={cn(
                "text-muted-foreground hover:bg-accent hover:text-foreground rounded px-1.5 py-0.5 text-[10px]",
                auto && "bg-accent text-foreground"
              )}
              onClick={() => setAuto((value) => !value)}
            >
              自动
            </button>
            <button
              type="button"
              aria-label="刷新"
              className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
              onClick={() => void load()}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            </button>
          </div>
          <div
            ref={scrollRef}
            onScroll={(event) => {
              const element = event.currentTarget
              stickRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40
            }}
            className="min-h-0 flex-1 overflow-auto p-2 font-mono text-[11px] leading-[1.6]"
          >
            {error ? (
              <p className="text-red-600 dark:text-red-400 break-all">{error}</p>
            ) : (
              visible.map((line, index) => (
                <div key={index} className={cn("whitespace-pre-wrap break-all", lineTone(line))}>
                  {line}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}