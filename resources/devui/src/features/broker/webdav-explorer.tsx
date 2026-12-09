import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { toast } from "@/lib/toast"
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Download,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  PanelRight,
  PictureInPicture2,
  RefreshCw,
  Search,
} from "lucide-react"

import { ContextMenu, ContextMenuItem } from "@/components/ui/context-menu"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TooltipHint } from "@/components/tooltip-hint"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { usePortalPictureInPicture } from "@/lib/use-picture-in-picture"
import { ContentPreview, type PreviewFile } from "@/features/zip-file/content-preview"
import { FileTypeIcon } from "@/features/zip-file/file-icon"
import { formatFileSize } from "@/features/zip-file/types"

import {
  davDownloadUrl,
  davList,
  type DavEndpoint,
  type DavEntry,
} from "./webdav"

type ViewMode = "details" | "icons"
type SortKey = "name" | "lastmod" | "type" | "size"

interface MenuState {
  x: number
  y: number
  entry?: DavEntry
}

export function WebDavExplorer({
  clientUrl,
  apiPath,
  title,
}: {
  clientUrl: string
  apiPath: string
  title?: string
}) {
  const endpoint = useMemo<DavEndpoint>(() => ({ clientUrl, apiPath }), [clientUrl, apiPath])
  const [path, setPath] = useState("")
  const [backStack, setBackStack] = useState<string[]>([])
  const [forwardStack, setForwardStack] = useState<string[]>([])
  const [entries, setEntries] = useState<DavEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [view, setView] = useState<ViewMode>("details")
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "name",
    desc: false,
  })
  const [showPreview, setShowPreview] = useState(true)
  const [previewWidth, setPreviewWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem("devui.dav.preview-width"))
    return Number.isFinite(saved) && saved >= 260 ? saved : 380
  })
  const [keyword, setKeyword] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const resizing = useRef(false)
  const resizeStartX = useRef(0)
  const resizeStartWidth = useRef(0)

  const pip = usePortalPictureInPicture()

  useEffect(() => {
    const element = bodyRef.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      const max = previewMaxWidth(element.clientWidth)
      setPreviewWidth((prev) => Math.min(prev, max))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    resizing.current = true
    resizeStartX.current = event.clientX
    resizeStartWidth.current = previewWidth
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing.current) return
    const bodyWidth = bodyRef.current?.clientWidth ?? 1200
    const delta = resizeStartX.current - event.clientX
    const next = Math.min(
      previewMaxWidth(bodyWidth),
      Math.max(260, resizeStartWidth.current + delta)
    )
    setPreviewWidth(next)
  }

  const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing.current) return
    resizing.current = false
    event.currentTarget.releasePointerCapture(event.pointerId)
    localStorage.setItem("devui.dav.preview-width", String(previewWidth))
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    davList(endpoint, path)
      .then((list) => {
        if (!cancelled) setEntries(list)
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "加载目录失败")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [endpoint, path, refreshKey])

  const navigate = useCallback(
    (dir: string) => {
      const next = normalizePath(dir)
      if (next === path) return
      setBackStack((stack) => [...stack, path])
      setForwardStack([])
      setSelectedPath(null)
      setKeyword("")
      setPath(next)
    },
    [path]
  )

  const goBack = () => {
    if (backStack.length === 0) return
    const target = backStack[backStack.length - 1]
    setBackStack((stack) => stack.slice(0, -1))
    setForwardStack((stack) => [path, ...stack])
    setSelectedPath(null)
    setKeyword("")
    setPath(target)
  }

  const goForward = () => {
    if (forwardStack.length === 0) return
    const target = forwardStack[0]
    setForwardStack((stack) => stack.slice(1))
    setBackStack((stack) => [...stack, path])
    setSelectedPath(null)
    setKeyword("")
    setPath(target)
  }

  const goUp = useCallback(() => {
    const parent = parentPath(path)
    if (parent === path) return
    navigate(parent)
  }, [navigate, path])

  const refresh = useCallback(() => {
    setRefreshKey((key) => key + 1)
  }, [])

  const visible = useMemo(() => {
    const search = keyword.trim().toLowerCase()
    const filtered = search
      ? entries.filter((entry) => entry.name.toLowerCase().includes(search))
      : entries
    return sortEntries(filtered, sort)
  }, [entries, keyword, sort])

  const selected = useMemo(
    () => visible.find((entry) => entry.path === selectedPath) ?? null,
    [selectedPath, visible]
  )

  const openItem = useCallback(
    (entry: DavEntry) => {
      setSelectedPath(entry.path)
      if (entry.isDir) {
        navigate(entry.path)
        return
      }
      setShowPreview(true)
    },
    [navigate]
  )

  const moveSelection = (delta: number) => {
    if (visible.length === 0) return
    const current = visible.findIndex((entry) => entry.path === selectedPath)
    const next =
      current < 0
        ? delta > 0
          ? 0
          : visible.length - 1
        : Math.min(visible.length - 1, Math.max(0, current + delta))
    setSelectedPath(visible[next].path)
  }

  const onListKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      moveSelection(1)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      moveSelection(-1)
    } else if (event.key === "Enter" && selected) {
      event.preventDefault()
      openItem(selected)
    } else if (event.key === "Backspace") {
      event.preventDefault()
      goUp()
    } else if (event.key === "F5") {
      event.preventDefault()
      refresh()
    }
  }

  const download = (entry: DavEntry) => {
    const anchor = document.createElement("a")
    anchor.href = davDownloadUrl(endpoint, entry.path)
    anchor.rel = "noreferrer"
    anchor.click()
  }

  if (pip.active && pip.container) {
    return createPortal(content(), pip.container)
  }

  return content()

  function content() {
    const crumbs = path.split("/").filter(Boolean)
    const rootLabel = title || "根目录"

    return (
      <div className="bg-card flex h-full min-h-0 flex-col overflow-hidden rounded-lg border">
        <div className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
          <NavButton label="后退" disabled={backStack.length === 0} onClick={goBack}>
            <ArrowLeft className="size-3.5" />
          </NavButton>
          <NavButton
            label="前进"
            disabled={forwardStack.length === 0}
            onClick={goForward}
          >
            <ArrowRight className="size-3.5" />
          </NavButton>
          <NavButton label="上一级" disabled={!path} onClick={goUp}>
            <ArrowUp className="size-3.5" />
          </NavButton>
          <NavButton label="刷新" disabled={loading} onClick={refresh}>
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </NavButton>

          <div className="bg-muted/40 mx-1 flex h-7 min-w-0 flex-1 items-center gap-0.5 overflow-hidden rounded-md border px-1.5">
            <button
              type="button"
              className="text-muted-foreground hover:bg-accent hover:text-foreground flex h-5 shrink-0 items-center gap-1 rounded px-1 transition-colors"
              onClick={() => navigate("")}
            >
              <HardDrive className="size-3.5" />
              <span className="max-w-40 truncate text-[11px]">{rootLabel}</span>
            </button>
            {crumbs.map((crumb, index) => (
              <span key={crumb} className="flex min-w-0 items-center gap-0.5">
                <ChevronRight className="text-muted-foreground/60 size-3 shrink-0" />
                <button
                  type="button"
                  className={cn(
                    "hover:bg-accent hover:text-foreground min-w-0 truncate rounded px-1 py-0.5 text-[11px] transition-colors",
                    index === crumbs.length - 1
                      ? "text-foreground font-medium"
                      : "text-muted-foreground"
                  )}
                  onClick={() => navigate(crumbs.slice(0, index + 1).join("/"))}
                >
                  {crumb}
                </button>
              </span>
            ))}
          </div>

          <div className="relative w-44 shrink-0">
            <Search className="text-muted-foreground absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
            <Input
              value={keyword}
              placeholder="搜索当前目录"
              aria-label="搜索当前目录"
              className="bg-muted/40 focus-visible:bg-background h-7 border-transparent pl-7 text-xs"
              onChange={(event) => setKeyword(event.target.value)}
            />
          </div>

          <ViewSwitcher mode={view} onChange={setView} />

          <TooltipHint content={showPreview ? "隐藏预览窗格" : "显示预览窗格"}>
            <button
              type="button"
              aria-label={showPreview ? "隐藏预览窗格" : "显示预览窗格"}
              aria-pressed={showPreview}
              className={cn(
                "flex size-7 items-center justify-center rounded-md transition-colors",
                showPreview
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
              onClick={() => setShowPreview((value) => !value)}
            >
              <PanelRight className="size-3.5" />
            </button>
          </TooltipHint>

          {pip.supported && !pip.active && (
            <NavButton label="画中画打开" onClick={() => void pip.open(title)}>
              <PictureInPicture2 className="size-3.5" />
            </NavButton>
          )}
        </div>

        <div ref={bodyRef} className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div
              role="group"
              aria-label="目录内容"
              tabIndex={0}
              className="min-h-0 flex-1 overflow-auto outline-none"
              onKeyDown={onListKeyDown}
              onClick={(event) => {
                if (event.target === event.currentTarget) setSelectedPath(null)
              }}
              onContextMenu={(event) => {
                if (event.target !== event.currentTarget) return
                event.preventDefault()
                setMenu({ x: event.clientX, y: event.clientY })
              }}
            >
              {loading && visible.length === 0 ? (
                <div className="text-muted-foreground flex h-full items-center justify-center">
                  <Loader2 className="size-4 animate-spin" />
                </div>
              ) : visible.length === 0 ? (
                <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-xs">
                  <FolderOpen className="size-8 opacity-40" />
                  <span>{keyword.trim() ? "没有匹配项" : "此文件夹为空"}</span>
                </div>
              ) : view === "details" ? (
                <DetailsView
                  entries={visible}
                  selectedPath={selectedPath}
                  sort={sort}
                  onSortChange={setSort}
                  onOpen={openItem}
                  onMenu={(event, entry) => {
                    event.preventDefault()
                    setSelectedPath(entry.path)
                    setMenu({ x: event.clientX, y: event.clientY, entry })
                  }}
                />
              ) : (
                <IconsView
                  entries={visible}
                  selectedPath={selectedPath}
                  onOpen={openItem}
                  onMenu={(event, entry) => {
                    event.preventDefault()
                    setSelectedPath(entry.path)
                    setMenu({ x: event.clientX, y: event.clientY, entry })
                  }}
                />
              )}
            </div>

            <div className="text-muted-foreground flex h-7 shrink-0 items-center gap-3 border-t px-3 text-[10px]">
              <span className="tabular-nums">{visible.length} 个项目</span>
              {selected && (
                <>
                  <span className="bg-border h-3 w-px" />
                  <span className="min-w-0 truncate">
                    已选择 {selected.name}
                    {!selected.isDir && ` · ${formatFileSize(selected.size)}`}
                  </span>
                </>
              )}
              {keyword.trim() && (
                <span className="truncate">筛选：{keyword.trim()}</span>
              )}
              <span className="text-muted-foreground/70 ml-auto hidden shrink-0 lg:inline">
                单击打开 · 右键更多
              </span>
              <span className="hidden shrink-0 xl:inline">WebDAV · {rootLabel}</span>
            </div>
          </div>

          {showPreview && (
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="调整预览窗格宽度"
                className="bg-border/40 hover:bg-primary/40 hidden w-1 shrink-0 cursor-col-resize touch-none transition-colors select-none sm:block"
                onPointerDown={startResize}
                onPointerMove={moveResize}
                onPointerUp={endResize}
                onPointerCancel={endResize}
              />
              <aside
                style={{ width: previewWidth }}
                className="hidden shrink-0 sm:block"
              >
                <PreviewPane endpoint={endpoint} entry={selected} />
              </aside>
            </>
          )}
        </div>

        <ContextMenu state={menu} onClose={() => setMenu(null)}>
          {menu?.entry ? (
            <>
              <ContextMenuItem
                onClick={() => {
                  const entry = menu.entry
                  setMenu(null)
                  if (entry) openItem(entry)
                }}
              >
                {menu.entry.isDir ? (
                  <FolderOpen className="size-4" />
                ) : (
                  <PanelRight className="size-4" />
                )}
                {menu.entry.isDir ? "打开" : "预览"}
              </ContextMenuItem>
              {!menu.entry.isDir && (
                <ContextMenuItem
                  onClick={() => {
                    const entry = menu.entry
                    setMenu(null)
                    if (entry) download(entry)
                  }}
                >
                  <Download className="size-4" />
                  下载
                </ContextMenuItem>
              )}
              <ContextMenuItem
                onClick={() => {
                  const entry = menu.entry
                  setMenu(null)
                  if (!entry) return
                  void navigator.clipboard
                    .writeText(`/${entry.path}`)
                    .then(() => toast.success("路径已复制"))
                    .catch(() => toast.error("复制路径失败"))
                }}
              >
                <ChevronRight className="size-4" />
                复制路径
              </ContextMenuItem>
            </>
          ) : (
            <>
              <ContextMenuItem
                onClick={() => {
                  setMenu(null)
                  refresh()
                }}
              >
                <RefreshCw className="size-4" />
                刷新
              </ContextMenuItem>
              <ContextMenuItem
                disabled={!path}
                onClick={() => {
                  setMenu(null)
                  goUp()
                }}
              >
                <ArrowUp className="size-4" />
                上一级
              </ContextMenuItem>
            </>
          )}
        </ContextMenu>
      </div>
    )
  }
}

function NavButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <TooltipHint content={label}>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground hover:text-foreground size-7 shrink-0"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
      </Button>
    </TooltipHint>
  )
}

function ViewSwitcher({
  mode,
  onChange,
}: {
  mode: ViewMode
  onChange: (mode: ViewMode) => void
}) {
  const options = [
    { value: "icons" as const, label: "大图标", icon: LayoutGrid },
    { value: "details" as const, label: "详细信息", icon: List },
  ]
  return (
    <div className="bg-muted/60 flex shrink-0 items-center gap-0.5 rounded-md p-0.5">
      {options.map((option) => {
        const Icon = option.icon
        return (
          <TooltipHint key={option.value} content={option.label}>
            <button
              type="button"
              aria-label={option.label}
              aria-pressed={mode === option.value}
              className={cn(
                "flex size-6 items-center justify-center rounded transition-colors",
                mode === option.value
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
              onClick={() => onChange(option.value)}
            >
              <Icon className="size-3.5" />
            </button>
          </TooltipHint>
        )
      })}
    </div>
  )
}

function DetailsView({
  entries,
  selectedPath,
  sort,
  onSortChange,
  onOpen,
  onMenu,
}: {
  entries: DavEntry[]
  selectedPath: string | null
  sort: { key: SortKey; desc: boolean }
  onSortChange: (sort: { key: SortKey; desc: boolean }) => void
  onOpen: (entry: DavEntry) => void
  onMenu: (event: React.MouseEvent, entry: DavEntry) => void
}) {
  const toggleSort = (key: SortKey) => {
    onSortChange(
      sort.key === key ? { key, desc: !sort.desc } : { key, desc: false }
    )
  }

  return (
    <table className="w-full table-fixed text-xs">
      <thead className="bg-card sticky top-0 z-10">
        <tr className="text-muted-foreground border-b text-[10px]">
          <SortHeader
            label="名称"
            active={sort.key === "name"}
            desc={sort.desc}
            onClick={() => toggleSort("name")}
          />
          <SortHeader
            label="修改日期"
            className="w-40"
            active={sort.key === "lastmod"}
            desc={sort.desc}
            onClick={() => toggleSort("lastmod")}
          />
          <SortHeader
            label="类型"
            className="hidden w-32 md:table-cell"
            active={sort.key === "type"}
            desc={sort.desc}
            onClick={() => toggleSort("type")}
          />
          <SortHeader
            label="大小"
            className="w-24 pr-3 text-right"
            align="right"
            active={sort.key === "size"}
            desc={sort.desc}
            onClick={() => toggleSort("size")}
          />
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => {
          const active = entry.path === selectedPath
          return (
            <tr
              key={entry.path}
              className={cn(
                "cursor-pointer border-b border-transparent",
                active ? "bg-accent" : "hover:bg-accent/50"
              )}
              onClick={() => onOpen(entry)}
              onContextMenu={(event) => onMenu(event, entry)}
            >
              <td className="px-2">
                <div className="flex h-7 min-w-0 items-center gap-2">
                  <FileTypeIcon
                    name={entry.name}
                    isDir={entry.isDir}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 truncate">{entry.name}</span>
                </div>
              </td>
              <td className="text-muted-foreground hidden px-2 md:table-cell">
                {entry.lastmod ? formatDateTime(entry.lastmod) : "—"}
              </td>
              <td className="text-muted-foreground hidden truncate px-2 md:table-cell">
                {entry.isDir ? "文件夹" : typeLabel(entry.name)}
              </td>
              <td className="text-muted-foreground pr-3 text-right font-mono tabular-nums">
                {entry.isDir ? "—" : formatFileSize(entry.size)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function SortHeader({
  label,
  className,
  align = "left",
  active,
  desc,
  onClick,
}: {
  label: string
  className?: string
  align?: "left" | "right"
  active: boolean
  desc: boolean
  onClick: () => void
}) {
  const Icon = active ? (desc ? ArrowDown : ArrowUp) : null
  return (
    <th className={cn("px-2 py-1.5 text-left font-medium", className)}>
      <button
        type="button"
        className={cn(
          "inline-flex items-center gap-1 rounded transition-colors hover:text-foreground",
          align === "right" && "ml-auto"
        )}
        onClick={onClick}
      >
        {label}
        {Icon && <Icon className="size-2.5" />}
      </button>
    </th>
  )
}

function IconsView({
  entries,
  selectedPath,
  onOpen,
  onMenu,
}: {
  entries: DavEntry[]
  selectedPath: string | null
  onOpen: (entry: DavEntry) => void
  onMenu: (event: React.MouseEvent, entry: DavEntry) => void
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] content-start gap-1 p-2">
      {entries.map((entry) => {
        const active = entry.path === selectedPath
        return (
          <div
            key={entry.path}
            tabIndex={-1}
            className={cn(
              "flex min-h-24 min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-md border px-2 py-2.5 text-center transition-colors",
              active
                ? "border-primary/30 bg-accent"
                : "hover:bg-accent/50 border-transparent"
            )}
            onClick={() => onOpen(entry)}
            onContextMenu={(event) => onMenu(event, entry)}
          >
            <span className="flex h-12 shrink-0 items-center justify-center">
              <FileTypeIcon name={entry.name} isDir={entry.isDir} className="size-11" />
            </span>
            <span className="line-clamp-2 w-full break-all text-[11px] leading-tight">
              {entry.name}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function PreviewPane({
  endpoint,
  entry,
}: {
  endpoint: DavEndpoint
  entry: DavEntry | null
}) {
  if (!entry) {
    return (
      <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs">
        <PanelRight className="size-7 opacity-30" />
        <span>选择文件以预览</span>
        <span className="text-[10px] opacity-70">单击文件即可预览</span>
      </div>
    )
  }

  if (entry.isDir) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="bg-muted/40 grid size-16 place-items-center rounded-lg border">
          <FileTypeIcon name={entry.name} isDir className="size-9" />
        </span>
        <div className="grid min-w-0 gap-1">
          <span className="truncate text-xs font-medium">{entry.name}</span>
          <span className="text-muted-foreground text-[10px]">文件夹</span>
          {entry.lastmod && (
            <span className="text-muted-foreground text-[10px]">
              修改时间 {formatDateTime(entry.lastmod)}
            </span>
          )}
        </div>
        <span className="text-muted-foreground text-[10px]">单击打开此文件夹</span>
      </div>
    )
  }

  const file: PreviewFile = {
    id: entry.path,
    file_name: entry.name,
    full_name: entry.path,
    file_size: entry.size,
    mime_type: "",
    is_directory: false,
  }

  return (
    <ContentPreview
      key={entry.path}
      file={file}
      source={{
        load: async () => {
          const response = await fetch(davDownloadUrl(endpoint, entry.path))
          if (!response.ok) {
            throw new Error(`请求失败（${response.status}）`)
          }
          return response.blob()
        },
        loadRange: async (start, end) => {
          const response = await fetch(davDownloadUrl(endpoint, entry.path), {
            headers: { Range: `bytes=${start}-${end - 1}` },
          })
          if (response.status !== 206) {
            const length = Number(response.headers.get("content-length") ?? 0)
            if (!response.ok || length > 64 * 1024 * 1024) {
              void response.body?.cancel()
              throw new Error("服务端不支持分片下载，无法预览该文件")
            }
          }
          return { blob: await response.blob(), partial: response.status === 206 }
        },
        downloadUrl: davDownloadUrl(endpoint, entry.path),
      }}
    />
  )
}

const TYPE_LABELS: Record<string, string> = {
  txt: "文本文档",
  md: "Markdown 文档",
  markdown: "Markdown 文档",
  json: "JSON 文件",
  jsonl: "JSON Lines 文件",
  ndjson: "NDJSON 文件",
  yaml: "YAML 文件",
  yml: "YAML 文件",
  toml: "TOML 文件",
  xml: "XML 文件",
  csv: "CSV 文件",
  log: "日志文件",
  go: "Go 源文件",
  js: "JavaScript 文件",
  ts: "TypeScript 文件",
  tsx: "TypeScript 文件",
  py: "Python 文件",
  java: "Java 源文件",
  sh: "Shell 脚本",
  conf: "配置文件",
  ini: "配置文件",
  doc: "Word 文档",
  docx: "Word 文档",
  xls: "Excel 工作表",
  xlsx: "Excel 工作表",
  ppt: "PowerPoint 演示文稿",
  pptx: "PowerPoint 演示文稿",
  pdf: "PDF 文档",
  png: "PNG 图片",
  jpg: "JPEG 图片",
  jpeg: "JPEG 图片",
  gif: "GIF 图片",
  webp: "WebP 图片",
  svg: "SVG 图片",
  ico: "图标",
  zip: "压缩文件夹",
  tar: "压缩文件夹",
  gz: "压缩文件夹",
  tgz: "压缩文件夹",
  rar: "压缩文件夹",
  "7z": "压缩文件夹",
}

function typeLabel(name: string): string {
  const index = name.lastIndexOf(".")
  if (index <= 0 || index === name.length - 1) return "文件"
  const ext = name.slice(index + 1).toLowerCase()
  return TYPE_LABELS[ext] ?? `${ext.toUpperCase()} 文件`
}

function normalizePath(path: string): string {
  return path.replace(/^\/+/, "").replace(/\/+$/, "")
}

function previewMaxWidth(bodyWidth: number): number {
  return Math.max(260, Math.min(640, bodyWidth - 420))
}

function parentPath(path: string): string {
  const normalized = normalizePath(path)
  if (!normalized) return ""
  const index = normalized.lastIndexOf("/")
  return index <= 0 ? "" : normalized.slice(0, index)
}

function sortEntries(
  list: DavEntry[],
  sort: { key: SortKey; desc: boolean }
): DavEntry[] {
  const sorted = [...list].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
    let result = 0
    switch (sort.key) {
      case "name":
        result = a.name.localeCompare(b.name, undefined, { numeric: true })
        break
      case "lastmod":
        result = timeValue(a.lastmod) - timeValue(b.lastmod)
        break
      case "type":
        result = typeName(a).localeCompare(typeName(b))
        break
      case "size":
        result = a.size - b.size
        break
    }
    return result
  })
  return sort.desc ? sorted.reverse() : sorted
}

function typeName(entry: DavEntry): string {
  return entry.isDir ? "" : typeLabel(entry.name)
}

function timeValue(value: string): number {
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? 0 : time
}