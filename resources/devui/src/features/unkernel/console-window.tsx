import { useEffect, useRef, useState } from "react"
import { FitAddon } from "@xterm/addon-fit"
import { Terminal, type ITheme } from "@xterm/xterm"
import { Minus, X } from "lucide-react"

import "@xterm/xterm/css/xterm.css"

import { cn } from "@/lib/utils"
import { toast } from "@/lib/toast"
import { useTheme } from "@/providers/theme-provider"

import type { KernelHandle } from "unkernel/web"

import { nextHostZ } from "./host-layer"

const DARK_THEME: ITheme = {
  background: "#000000",
  foreground: "#e0e0e0",
  cursor: "#e0e0e0",
  selectionBackground: "#3a3a3a",
  black: "#1f1f1f",
  red: "#e06c75",
  green: "#98c379",
  yellow: "#e5c07b",
  blue: "#61afef",
  magenta: "#c678dd",
  cyan: "#56b6c2",
  white: "#dcdfe4",
  brightBlack: "#8b93a1",
  brightRed: "#ff7b86",
  brightGreen: "#b3e09a",
  brightYellow: "#f5d38f",
  brightBlue: "#7cc4ff",
  brightMagenta: "#d8a0ee",
  brightCyan: "#7fd6e2",
  brightWhite: "#ffffff",
}

const LIGHT_THEME: ITheme = {
  background: "#ffffff",
  foreground: "#1f1f1f",
  cursor: "#1f1f1f",
  selectionBackground: "#c8d6e5",
  black: "#1f1f1f",
  red: "#b91c1c",
  green: "#15803d",
  yellow: "#8a6d00",
  blue: "#1d4ed8",
  magenta: "#7e22ce",
  cyan: "#0e7490",
  white: "#4b5563",
  brightBlack: "#6b7280",
  brightRed: "#dc2626",
  brightGreen: "#16a34a",
  brightYellow: "#a16207",
  brightBlue: "#2563eb",
  brightMagenta: "#9333ea",
  brightCyan: "#0891b2",
  brightWhite: "#111827",
}

function cssColor(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  return value || fallback
}

function terminalTheme(dark: boolean): ITheme {
  const foreground = cssColor("--card-foreground", dark ? "#f7f8f8" : "#0f1011")
  return {
    ...(dark ? DARK_THEME : LIGHT_THEME),
    background: cssColor("--card", dark ? "#0f1011" : "#ffffff"),
    foreground,
    cursor: foreground,
    selectionBackground: dark ? "#2a2d35" : "#d4d6dd",
  }
}

const MIN_WIDTH = 320
const MIN_HEIGHT = 200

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

const BAR_HEIGHT = 30

function colorLine(line: string): string {
  return line.replace("[  OK  ]", "\x1b[32m[  OK  ]\x1b[0m")
}

export function ConsoleWindow({
  vm,
  live,
  booted,
  focused = true,
  onClose,
  onActivate,
  raiseKey = 0,
  className,
}: {
  vm: KernelHandle | null
  live: string[]
  booted: boolean
  focused?: boolean
  onClose: () => void
  onActivate?: () => void
  raiseKey?: number
  className?: string
}) {
  const { isDark } = useTheme()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const outputRef = useRef<(() => void) | null>(null)
  const vmRef = useRef<KernelHandle | null>(null)
  const bootedRef = useRef(booted)
  const prevBootedRef = useRef(booted)
  const liveRef = useRef(live)
  const writtenRef = useRef(0)
  const placeholderRef = useRef(false)
  const [minimized, setMinimized] = useState(false)
  const [position, setPosition] = useState({ x: 52, y: 44 })
  const [size, setSize] = useState({ width: 720, height: 460 })
  const maximizedRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null)
  const [z, setZ] = useState(() => nextHostZ())
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null)

  useEffect(() => {
    const parent = frameRef.current?.parentElement
    if (!parent) return
    const width = Math.min(720, Math.max(MIN_WIDTH, parent.clientWidth - 24))
    const height = Math.min(460, Math.max(MIN_HEIGHT, parent.clientHeight - 24))
    setSize({ width, height })
    setPosition({
      x: Math.max(0, Math.round((parent.clientWidth - width) / 2)),
      y: Math.max(0, Math.round((parent.clientHeight - height) / 2)),
    })
  }, [])

  useEffect(() => {
    bootedRef.current = booted
  }, [booted])

  useEffect(() => {
    if (raiseKey > 0) setZ(nextHostZ())
  }, [raiseKey])

  useEffect(() => {
    liveRef.current = live
  }, [live])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new Terminal({
      cursorBlink: true,
      allowProposedApi: true,
      fontFamily:
        'SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
      fontSize: 13,
      scrollback: 5000,
      theme: terminalTheme(document.documentElement.classList.contains("dark")),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(container)
    fit.fit()

    const fallbackCopy = (text: string) => {
      const area = document.createElement("textarea")
      area.value = text
      area.style.position = "fixed"
      area.style.left = "-9999px"
      document.body.appendChild(area)
      area.select()
      document.execCommand("copy")
      area.remove()
    }

    const copySelection = async () => {
      const text = term.getSelection()
      if (!text) return
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
        } else {
          fallbackCopy(text)
        }
        term.clearSelection()
        term.focus()
      } catch {
        try {
          fallbackCopy(text)
          term.clearSelection()
        } catch {
          toast.error("复制失败，请手动复制")
        }
      }
    }

    const pasteFromClipboard = async () => {
      if (!navigator.clipboard?.readText) {
        toast.error("当前浏览器不支持读取剪贴板")
        return
      }
      try {
        const text = await navigator.clipboard.readText()
        if (text) term.paste(text)
      } catch {
        toast.error("无法读取剪贴板")
      }
    }

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown" || event.altKey || !(event.ctrlKey || event.metaKey)) {
        return true
      }
      const key = event.key.toLowerCase()
      if (key === "c") {
        if (!term.hasSelection()) return true
        event.preventDefault()
        void copySelection()
        return false
      }
      if (key === "v") {
        event.preventDefault()
        if (!event.repeat) void pasteFromClipboard()
        return false
      }
      return true
    })

    writtenRef.current = 0
    const pending = liveRef.current
    if (pending.length) {
      for (const line of pending) term.write(`${colorLine(line)}\r\n`)
      writtenRef.current = pending.length
      term.scrollToBottom()
    } else {
      placeholderRef.current = true
      term.write("\x1b[90mStarting unkernel…\x1b[0m")
    }

    const observer = new ResizeObserver(() => {
      fit.fit()
      const term = termRef.current
      if (term) vmRef.current?.resize(term.cols, term.rows)
    })
    observer.observe(container)

    const themeObserver = new MutationObserver(() => {
      term.options.theme = terminalTheme(document.documentElement.classList.contains("dark"))
      term.refresh(0, Math.max(0, term.rows - 1))
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })

    termRef.current = term
    fitRef.current = fit

    return () => {
      observer.disconnect()
      themeObserver.disconnect()
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [])

  useEffect(() => {
    vmRef.current = vm
    const term = termRef.current
    if (!term || !vm) return

    const dataDisposable = term.onData((data) => vm.write(data))
    outputRef.current = vm.onOutput((bytes) => {
      if (bootedRef.current) term.write(bytes)
    })
    vm.resize(term.cols, term.rows)

    if (bootedRef.current) {
      term.write("\r\n")
      vm.write("\n")
    }

    return () => {
      dataDisposable.dispose()
      outputRef.current?.()
      outputRef.current = null
    }
  }, [vm])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    const from = writtenRef.current
    if (from >= live.length) return
    if (from === 0 && placeholderRef.current) {
      placeholderRef.current = false
      term.write("\x1b[2K\r")
    }
    for (const line of live.slice(from)) term.write(`${colorLine(line)}\r\n`)
    writtenRef.current = live.length
    term.scrollToBottom()
  }, [live])

  useEffect(() => {
    if (prevBootedRef.current === booted) return
    prevBootedRef.current = booted
    if (!booted) return
    const term = termRef.current
    if (!term) return
    term.write("\r\n")
    vmRef.current?.write("\n")
    term.focus()
  }, [booted])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.theme = terminalTheme(isDark)
    term.refresh(0, Math.max(0, term.rows - 1))
  }, [isDark])

  useEffect(() => {
    if (minimized) return
    const id = window.requestAnimationFrame(() => {
      fitRef.current?.fit()
      const term = termRef.current
      if (term) vmRef.current?.resize(term.cols, term.rows)
    })
    return () => window.cancelAnimationFrame(id)
  }, [minimized])

  const focus = () => {
    setZ(nextHostZ())
    onActivate?.()
    termRef.current?.focus()
  }

  const toggleMaximize = () => {
    const parent = frameRef.current?.parentElement
    if (!parent) return
    if (maximizedRef.current) {
      const saved = maximizedRef.current
      maximizedRef.current = null
      setPosition({ x: saved.x, y: saved.y })
      setSize({ width: saved.width, height: saved.height })
      return
    }
    maximizedRef.current = { x: position.x, y: position.y, width: size.width, height: size.height }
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
    maximizedRef.current = null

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
      data-console-window="1"
      className={cn(
        "bg-card text-card-foreground absolute flex flex-col overflow-hidden rounded-md border shadow-lg shadow-black/20 backdrop-blur-xl",
        className
      )}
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
          dragRef.current = {
            startX: event.clientX,
            startY: event.clientY,
            originX: position.x,
            originY: position.y,
          }
          const move = (moveEvent: PointerEvent) => {
            const drag = dragRef.current
            if (!drag || maximizedRef.current) return
            setPosition({
              x: Math.max(0, drag.originX + moveEvent.clientX - drag.startX),
              y: Math.max(0, drag.originY + moveEvent.clientY - drag.startY),
            })
          }
          const up = () => {
            dragRef.current = null
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", up)
          }
          window.addEventListener("pointermove", move)
          window.addEventListener("pointerup", up)
        }}
      >
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-[11px] font-medium">
          终端
        </span>
        <button
          type="button"
          aria-label={minimized ? "还原" : "最小化"}
          title={minimized ? "还原" : "最小化"}
          className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setMinimized((value) => !value)}
        >
          <Minus className="size-3" />
        </button>
        <button
          type="button"
          aria-label="关闭"
          title="关闭"
          className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-5 place-items-center rounded"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onClose}
        >
          <X className="size-3" />
        </button>
      </div>
      <div
        ref={containerRef}
        className={cn("bg-card min-h-0 flex-1 overflow-hidden p-2", minimized && "hidden")}
      />
    </div>
  )
}





