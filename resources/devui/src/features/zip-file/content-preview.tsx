import { useEffect, useMemo, useRef, useState } from "react"
import Editor from "@monaco-editor/react"
import type { editor } from "monaco-editor"
import {
  Binary,
  Braces,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  FileWarning,
  FolderOpen,
  Info,
  Loader2,
  Save,
  Search,
  Square,
} from "lucide-react"
import { toast } from "@/lib/toast"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TooltipHint } from "@/components/tooltip-hint"
import { getMonacoFontFamily } from "@/lib/fonts"
import { useIsDark } from "@/features/zip-file/file-icon"
import { useTheme } from "@/providers/theme-provider"

import { CsvTable, JsonlPreview, MarkdownPreview } from "./renderers"
import {
  fileExtension,
  formatFileSize,
  isImageFile,
  isTextFile,
  MAX_EDITABLE_SIZE,
} from "./types"

export interface PreviewFile {
  id: string
  file_name: string
  full_name: string
  file_size: number
  mime_type: string
  is_directory: boolean
}

export interface PreviewRangeResult {
  blob: Blob
  partial: boolean
}

export interface ContentPreviewSource {
  load: () => Promise<Blob>
  /** 按字节区间加载（end 为开区间）；仅在数据源支持 HTTP Range 时提供。 */
  loadRange?: (start: number, end: number) => Promise<PreviewRangeResult>
  downloadUrl: string
  save?: (content: string) => Promise<void>
}

const PARTIAL_CHUNK_SIZE = 512 * 1024
const HEX_PAGE_SIZE = 64 * 1024

const EDITABLE_LANGUAGES: Record<string, string> = {
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  ts: "typescript", tsx: "typescript",
  json: "json", jsonc: "json", json5: "json",
  html: "html", htm: "html", vue: "html", svelte: "html", astro: "html",
  css: "css", scss: "scss", less: "less", sass: "scss",
  md: "markdown", markdown: "markdown",
  yaml: "yaml", yml: "yaml",
  xml: "xml", svg: "xml",
  sh: "shell", bash: "shell", zsh: "shell",
  py: "python", rb: "ruby", php: "php",
  sql: "sql", java: "java", c: "c", h: "c", cpp: "cpp", hpp: "cpp",
  cs: "csharp", rs: "rust", go: "go", kt: "kotlin", kts: "kotlin",
  swift: "swift", scala: "scala", lua: "lua", r: "r", dart: "dart",
  toml: "ini", ini: "ini", env: "ini", conf: "ini", properties: "ini",
  proto: "proto", graphql: "graphql", gql: "graphql",
  dockerfile: "dockerfile", makefile: "makefile", perl: "perl",
  ps1: "powershell", bat: "bat", cmd: "bat",
  diff: "diff", patch: "diff",
}

export function ContentPreview({
  file,
  source,
  onChanged,
}: {
  file: PreviewFile
  source: ContentPreviewSource
  onChanged?: () => void
}) {
  const isDir = file.is_directory
  const isImage = isImageFile(file.file_name, file.mime_type)
  const isText = isTextFile(file.file_name, file.mime_type)
  const ext = fileExtension(file.file_name)
  const isSvg = ext === "svg"
  const isMarkdown = ext === "md" || ext === "markdown"
  const isCsv = ext === "csv" || ext === "tsv"
  const isJsonl = ext === "jsonl" || ext === "ndjson"
  const readOnly = !source.save
  const oversized = file.file_size > MAX_EDITABLE_SIZE
  const canPartial = Boolean(source.loadRange) && isText && !isSvg
  const partialMode = oversized && canPartial
  const hexAvailable = Boolean(source.loadRange) || (!oversized && Boolean(source.load))

  const [content, setContent] = useState<string>("")
  const [imageUrl, setImageUrl] = useState<string>("")
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [split, setSplit] = useState(false)
  const [csvEdit, setCsvEdit] = useState(false)
  const [jsonlRaw, setJsonlRaw] = useState(false)
  const [partialActive, setPartialActive] = useState(false)
  const [partialChunk, setPartialChunk] = useState(0)
  const [partialTotal, setPartialTotal] = useState<number | null>(null)
  const [partialHasNext, setPartialHasNext] = useState(false)
  const [partialLoading, setPartialLoading] = useState(false)
  const [hexMode, setHexMode] = useState(false)
  const [binaryHint, setBinaryHint] = useState(false)
  const chunkTexts = useRef<string[]>([])
  const chunkEof = useRef(false)
  const partialDecoder = useRef<TextDecoder | null>(null)
  const hexCache = useRef<Uint8Array | null>(null)
  const originalContentRef = useRef("")
  const previewRef = useRef<HTMLDivElement | null>(null)
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null)

  useEffect(() => {
    setHexMode(false)
    setBinaryHint(false)
    hexCache.current = null
  }, [file.id, file.full_name])

  useEffect(() => {
    if (isDir || oversized) return

    let cancelled = false
    setLoading(true)
    setContent("")
    originalContentRef.current = ""
    setImageUrl("")
    setDirty(false)
    setPartialActive(false)
    setPartialChunk(0)
    setPartialTotal(null)
    setPartialHasNext(false)
    setBinaryHint(false)
    chunkTexts.current = []
    chunkEof.current = false

    source
      .load()
      .then((blob) => {
        if (cancelled) return
        if (isSvg) {
          blob.text().then((t) => {
            if (!cancelled) {
              const url = URL.createObjectURL(
                new Blob([t], { type: "image/svg+xml" })
              )
              setImageUrl(url)
            }
          })
        } else if (isImage) {
          setImageUrl(URL.createObjectURL(blob))
        } else if (isText) {
          blob.text().then((t) => {
            if (!cancelled) {
              originalContentRef.current = t
              setContent(t)
              setBinaryHint(isBinaryText(t))
            }
          })
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "加载失败")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.full_name, isDir, oversized])

  useEffect(() => {
    if (isDir || !partialMode || !source.loadRange) return

    let cancelled = false
    setLoading(true)
    setContent("")
    setPartialActive(false)
    setPartialChunk(0)
    setPartialTotal(null)
    setPartialHasNext(false)
    setDirty(false)
    setBinaryHint(false)
    originalContentRef.current = ""
    partialDecoder.current = new TextDecoder()
    chunkTexts.current = []
    chunkEof.current = false

    const loadFirst = async () => {
      const { blob, partial } = await source.loadRange!(0, PARTIAL_CHUNK_SIZE)
      const buffer = new Uint8Array(await blob.arrayBuffer())
      if (cancelled) return

      if (!partial) {
        const fullText = new TextDecoder().decode(buffer)
        setContent(fullText)
        setBinaryHint(isBinaryText(fullText))
        setPartialActive(false)
        setPartialHasNext(false)
        return
      }

      const decoder = partialDecoder.current ?? new TextDecoder()
      const text = decoder.decode(buffer, { stream: true })
      const more = buffer.byteLength >= PARTIAL_CHUNK_SIZE
      chunkTexts.current = [more ? text : text + decoder.decode()]
      chunkEof.current = !more
      setContent(chunkTexts.current[0] ?? "")
      setBinaryHint(isBinaryText(chunkTexts.current[0] ?? ""))
      setPartialActive(true)
      const total =
        file.file_size > 0 ? Math.ceil(file.file_size / PARTIAL_CHUNK_SIZE) : null
      setPartialTotal(total)
      setPartialHasNext(
        total !== null ? total > 1 : !chunkEof.current || chunkTexts.current.length > 1
      )
    }

    loadFirst()
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "加载失败")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.full_name, isDir, partialMode])

  const ensureChunk = async (index: number) => {
    if (!source.loadRange) return
    while (!chunkEof.current && chunkTexts.current.length <= index) {
      const current = chunkTexts.current.length
      const start = current * PARTIAL_CHUNK_SIZE
      const { blob, partial } = await source.loadRange(start, start + PARTIAL_CHUNK_SIZE)

      if (!partial) {
        const full = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()))
        chunkTexts.current = [full]
        chunkEof.current = true
        setPartialActive(false)
        return
      }

      const buffer = new Uint8Array(await blob.arrayBuffer())
      const decoder = partialDecoder.current ?? new TextDecoder()
      const text = decoder.decode(buffer, { stream: true })
      const more = buffer.byteLength >= PARTIAL_CHUNK_SIZE
      if (more) {
        chunkTexts.current.push(text)
      } else {
        chunkTexts.current.push(text + decoder.decode())
        chunkEof.current = true
      }
    }
  }

  const goChunk = async (index: number) => {
    if (!source.loadRange || partialLoading || index < 0) return
    if (partialTotal !== null && index >= partialTotal) return
    setPartialLoading(true)
    try {
      await ensureChunk(index)
      const available = chunkTexts.current.length
      if (available === 0) return
      const target = Math.min(index, available - 1)
      const nextText = chunkTexts.current[target] ?? ""
      setPartialChunk(target)
      setContent(nextText)
      setBinaryHint(isBinaryText(nextText))
      setPartialHasNext(
        partialTotal !== null
          ? target + 1 < partialTotal
          : chunkTexts.current.length > target + 1 || !chunkEof.current
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载分片失败")
    } finally {
      setPartialLoading(false)
    }
  }

  const hasPrevChunk = partialChunk > 0
  const hasNextChunk = partialHasNext

  const loadHexChunk = async (start: number, size: number): Promise<Uint8Array> => {
    if (hexCache.current) return hexCache.current.slice(start, start + size)

    if (source.loadRange) {
      const { blob, partial } = await source.loadRange(start, start + size)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (partial) return bytes
      hexCache.current = bytes
      return bytes.slice(start, start + size)
    }

    const blob = await source.load()
    hexCache.current = new Uint8Array(await blob.arrayBuffer())
    return hexCache.current.slice(start, start + size)
  }

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl)
    }
  }, [imageUrl])

  const language = useMemo(() => {
    const ext = fileExtension(file.file_name)
    return EDITABLE_LANGUAGES[ext] ?? "plaintext"
  }, [file.file_name])

  const handleEditorChange = (value: string) => {
    setContent(value)
    setDirty(value !== originalContentRef.current)
  }

  if (hexMode) {
    return (
      <HexView
        file={file}
        downloadUrl={source.downloadUrl}
        load={loadHexChunk}
        onClose={() => setHexMode(false)}
      />
    )
  }

  if (isDir) {
    return (
      <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2">
        <FolderOpen className="size-10 opacity-40" />
        <span className="text-sm">目录</span>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="text-muted-foreground size-5 animate-spin" />
      </div>
    )
  }

  if (oversized && !partialMode) {
    return (
      <div className="flex h-full flex-col">
        <PreviewHeader
          file={file}
          downloadUrl={source.downloadUrl}
          onHex={hexAvailable ? () => setHexMode(true) : undefined}
        />
        <div className="text-muted-foreground flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <FileWarning className="size-10 opacity-40" />
          <span className="text-sm">文件过大，暂不支持文本预览</span>
          <span className="text-xs">
            {formatFileSize(file.file_size)}（文本上限 1 MB）
          </span>
          {hexAvailable && (
            <Button size="sm" variant="outline" onClick={() => setHexMode(true)}>
              <Binary /> 以 Hex 查看
            </Button>
          )}
        </div>
      </div>
    )
  }

  if (isImage) {
    return (
      <div className="flex h-full flex-col">
        <PreviewHeader
          file={file}
          downloadUrl={source.downloadUrl}
          onHex={hexAvailable ? () => setHexMode(true) : undefined}
        />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-auto p-4">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={file.file_name}
              className="max-h-full max-w-full object-contain"
            />
          ) : null}
          <div className="text-muted-foreground text-xs">
            {file.file_name} · {formatFileSize(file.file_size)}
          </div>
        </div>
      </div>
    )
  }

  if (!isText) {
    return (
      <div className="flex h-full flex-col">
        <PreviewHeader
          file={file}
          downloadUrl={source.downloadUrl}
          onHex={hexAvailable ? () => setHexMode(true) : undefined}
        />
        <div className="text-muted-foreground flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <FileWarning className="size-10 opacity-40" />
          <span className="text-sm">该类型文件不支持文本预览</span>
          <span className="text-xs">{formatFileSize(file.file_size)}</span>
          {hexAvailable && (
            <Button size="sm" variant="outline" onClick={() => setHexMode(true)}>
              <Binary /> 以 Hex 查看
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1">
        <div className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
          {file.file_name} · {formatFileSize(file.file_size)}
        </div>
        <div className="flex items-center gap-1">
          <TooltipHint content="下载">
            <a
              href={source.downloadUrl}
              aria-label="下载"
              className="hover:bg-accent hover:text-accent-foreground flex size-7 items-center justify-center rounded-md"
            >
              <Download className="size-3.5" />
            </a>
          </TooltipHint>
          {hexAvailable && (
            <TooltipHint content="Hex 视图">
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Hex 视图"
                onClick={() => setHexMode(true)}
              >
                <Binary />
              </Button>
            </TooltipHint>
          )}
          {isMarkdown && (
            <TooltipHint content={split ? "取消分屏" : "分屏预览"}>
              <Button
                variant={split ? "secondary" : "ghost"}
                size="icon"
                className="size-7"
                aria-label={split ? "取消分屏" : "分屏预览"}
                onClick={() => setSplit((v) => !v)}
              >
                <Columns2 />
              </Button>
            </TooltipHint>
          )}
          {isCsv && (
            <TooltipHint content={csvEdit ? "表格模式" : "源码编辑"}>
              <Button
                variant={csvEdit ? "secondary" : "ghost"}
                size="icon"
                className="size-7"
                aria-label={csvEdit ? "表格模式" : "源码编辑"}
                onClick={() => setCsvEdit((v) => !v)}
              >
                <Square />
              </Button>
            </TooltipHint>
          )}
          {isJsonl && (
            <TooltipHint content={jsonlRaw ? "解析视图" : "源码视图"}>
              <Button
                variant={jsonlRaw ? "secondary" : "ghost"}
                size="icon"
                className="size-7"
                aria-label={jsonlRaw ? "解析视图" : "源码视图"}
                onClick={() => setJsonlRaw((v) => !v)}
              >
                <Braces />
              </Button>
            </TooltipHint>
          )}
          {source.save && !partialActive && (
            <Button
              size="sm"
              disabled={!dirty || saving}
              onClick={async () => {
                if (!source.save) return
                setSaving(true)
                try {
                  await source.save(content)
                  toast.success("保存成功")
                  originalContentRef.current = content
                  setDirty(false)
                  onChanged?.()
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "保存失败")
                } finally {
                  setSaving(false)
                }
              }}
            >
              <Save /> {saving ? "保存中…" : "保存"}
            </Button>
          )}
        </div>
      </div>

      {partialActive && (
        <div className="bg-muted/40 text-muted-foreground flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-[11px]">
          <Info className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">
            文件较大，按 512 KB 分片预览 · 第 {partialChunk + 1} 段
            {partialTotal !== null && ` / ${partialTotal} 段`}
            {file.file_size > 0 && ` · 共 ${formatFileSize(file.file_size)}`}
          </span>
          {partialLoading && <Loader2 className="size-3 shrink-0 animate-spin" />}
          <div className="flex shrink-0 items-center gap-1">
            <TooltipHint content="上一段">
              <Button
                variant="outline"
                size="icon"
                className="size-6"
                aria-label="上一段"
                disabled={!hasPrevChunk || partialLoading}
                onClick={() => void goChunk(partialChunk - 1)}
              >
                <ChevronLeft className="size-3.5" />
              </Button>
            </TooltipHint>
            <TooltipHint content="下一段">
              <Button
                variant="outline"
                size="icon"
                className="size-6"
                aria-label="下一段"
                disabled={!hasNextChunk || partialLoading}
                onClick={() => void goChunk(partialChunk + 1)}
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </TooltipHint>
          </div>
        </div>
      )}

      {binaryHint && (
        <div className="flex flex-wrap items-center gap-2 border-b bg-amber-500/5 px-3 py-1.5 text-[11px] text-amber-600 dark:text-amber-400">
          <FileWarning className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">
            当前内容疑似二进制文件，文本视图可能不可读
          </span>
          {hexAvailable && (
            <Button
              size="sm"
              variant="outline"
              className="h-6 shrink-0 px-2 text-[11px]"
              onClick={() => setHexMode(true)}
            >
              以 Hex 查看
            </Button>
          )}
        </div>
      )}

      {isJsonl && !jsonlRaw ? (
        <div className="min-h-0 flex-1">
          <JsonlPreview content={content} />
        </div>
      ) : isCsv && !csvEdit ? (
        <div className="min-h-0 flex-1">
          <CsvTable content={content} />
        </div>
      ) : isMarkdown && split ? (
        <div className="flex min-h-0 flex-1 divide-x divide-border">
          <div className="bg-card min-w-0 flex-1">
            <CodeEditor
              path={file.full_name}
              language={language}
              value={content}
              readOnly={readOnly || partialActive}
              onMount={(editor) => {
                editorRef.current = editor
                editor.onDidScrollChange(() => {
                  const preview = previewRef.current
                  if (!preview) return
                  const editorScrollable = editor.getScrollHeight() - editor.getLayoutInfo().height
                  const previewScrollable = preview.scrollHeight - preview.clientHeight
                  if (editorScrollable <= 0 || previewScrollable <= 0) return
                  const ratio = editor.getScrollTop() / editorScrollable
                  preview.scrollTop = ratio * previewScrollable
                })
              }}
              onChange={(value) => {
                handleEditorChange(value)
              }}
            />
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <MarkdownPreview content={content} containerRef={previewRef} />
          </div>
        </div>
      ) : isMarkdown ? (
        <div className="min-h-0 flex-1">
          <MarkdownPreview content={content} />
        </div>
      ) : (
        <div className="bg-card min-h-0 flex-1">
          <CodeEditor
            path={file.full_name}
            language={language}
            value={content}
            readOnly={readOnly || partialActive}
            onChange={(value) => {
              handleEditorChange(value)
            }}
          />
        </div>
      )}
    </div>
  )
}

function PreviewHeader({
  file,
  downloadUrl,
  onHex,
}: {
  file: PreviewFile
  downloadUrl: string
  onHex?: () => void
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b px-3 py-1">
      <div className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
        {file.file_name} · {formatFileSize(file.file_size)}
      </div>
      <div className="flex items-center gap-1">
        {onHex && (
          <TooltipHint content="Hex 视图">
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Hex 视图"
              onClick={onHex}
            >
              <Binary />
            </Button>
          </TooltipHint>
        )}
        <TooltipHint content="下载">
          <a
            href={downloadUrl}
            aria-label="下载"
            className="hover:bg-accent hover:text-accent-foreground flex size-7 items-center justify-center rounded-md"
          >
            <Download className="size-3.5" />
          </a>
        </TooltipHint>
      </div>
    </div>
  )
}

function CodeEditor({
  path,
  language,
  value,
  readOnly = false,
  onChange,
  onMount,
}: {
  path: string
  language: string
  value: string
  readOnly?: boolean
  onChange: (value: string) => void
  onMount?: (editor: editor.IStandaloneCodeEditor) => void
}) {
  const dark = useIsDark()
  const { font } = useTheme()

  return (
    <Editor
      path={path}
      language={language}
      value={value}
      theme={dark ? "vs-dark" : "light"}
      beforeMount={(monaco) => {
        monaco.editor.defineTheme("near-black", {
          base: "vs-dark",
          inherit: true,
          rules: [],
          colors: {
            "editor.background": "#0f1011",
            "editorGutter.background": "#0f1011",
          },
        })
      }}
      onMount={(editor, monaco) => {
        monaco.editor.setTheme(dark ? "near-black" : "light")
        editor.updateOptions({ theme: dark ? "near-black" : "light" })
        onMount?.(editor)
      }}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        fontFamily: getMonacoFontFamily(font),
        scrollBeyondLastLine: false,
        automaticLayout: true,
        wordWrap: "on",
        tabSize: 4,
        readOnly,
      }}
      onChange={(value) => onChange(value ?? "")}
    />
  )
}

function HexView({
  file,
  downloadUrl,
  load,
  onClose,
}: {
  file: PreviewFile
  downloadUrl: string
  load: (start: number, size: number) => Promise<Uint8Array>
  onClose: () => void
}) {
  const [offset, setOffset] = useState(0)
  const [bytes, setBytes] = useState<Uint8Array | null>(null)
  const [loading, setLoading] = useState(true)
  const [target, setTarget] = useState("")
  const requestId = useRef(0)

  const loadAt = async (start: number) => {
    const id = ++requestId.current
    setLoading(true)
    try {
      const data = await load(Math.max(0, start), HEX_PAGE_SIZE)
      if (id !== requestId.current) return
      setBytes(data)
      setOffset(Math.max(0, start))
    } catch (err) {
      if (id === requestId.current) {
        toast.error(err instanceof Error ? err.message : "加载失败")
      }
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  useEffect(() => {
    void loadAt(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.full_name])

  const end = offset + (bytes?.byteLength ?? 0)
  const hasPrev = offset > 0
  const hasNext =
    file.file_size > 0
      ? end < file.file_size
      : (bytes?.byteLength ?? 0) === HEX_PAGE_SIZE
  const dump = useMemo(() => (bytes ? toHexDump(bytes, offset) : ""), [bytes, offset])

  const jump = () => {
    const raw = target.trim()
    if (!raw) return
    const value = /^0x/i.test(raw) ? Number.parseInt(raw.slice(2), 16) : Number(raw)
    if (!Number.isFinite(value) || value < 0) {
      toast.error("请输入有效的偏移量（十进制或 0x 开头的十六进制）")
      return
    }
    const max = file.file_size > 0 ? Math.max(0, file.file_size - 1) : value
    void loadAt(Math.min(Math.floor(value), max))
    setTarget("")
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-1">
        <div className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
          {file.file_name} · {formatFileSize(file.file_size)} · Hex
        </div>
        <div className="flex items-center gap-1">
          <Input
            value={target}
            placeholder="0x0 / 1024"
            aria-label="跳转到偏移"
            className="h-7 w-32 font-mono text-xs"
            onChange={(event) => setTarget(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") jump()
            }}
          />
          <TooltipHint content="跳转偏移">
            <Button
              variant="outline"
              size="icon"
              className="size-7"
              aria-label="跳转偏移"
              onClick={jump}
            >
              <Search className="size-3.5" />
            </Button>
          </TooltipHint>
          <TooltipHint content="下载">
            <a
              href={downloadUrl}
              aria-label="下载"
              className="hover:bg-accent hover:text-accent-foreground flex size-7 items-center justify-center rounded-md"
            >
              <Download className="size-3.5" />
            </a>
          </TooltipHint>
          <TooltipHint content="返回普通预览">
            <Button
              variant="secondary"
              size="icon"
              className="size-7"
              aria-label="返回普通预览"
              onClick={onClose}
            >
              <Binary />
            </Button>
          </TooltipHint>
        </div>
      </div>

      <div className="bg-muted/40 text-muted-foreground flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-[11px]">
        <Info className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1">
          十六进制视图 · 0x{offset.toString(16).padStart(8, "0")} – 0x
          {end.toString(16).padStart(8, "0")}
          {file.file_size > 0 && ` · 共 ${formatFileSize(file.file_size)}`}
        </span>
        {loading && <Loader2 className="size-3 shrink-0 animate-spin" />}
        <div className="flex shrink-0 items-center gap-1">
          <TooltipHint content="上一页">
            <Button
              variant="outline"
              size="icon"
              className="size-6"
              aria-label="上一页"
              disabled={!hasPrev || loading}
              onClick={() => void loadAt(offset - HEX_PAGE_SIZE)}
            >
              <ChevronLeft className="size-3.5" />
            </Button>
          </TooltipHint>
          <TooltipHint content="下一页">
            <Button
              variant="outline"
              size="icon"
              className="size-6"
              aria-label="下一页"
              disabled={!hasNext || loading}
              onClick={() => void loadAt(end)}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </TooltipHint>
        </div>
      </div>

      {loading && !bytes ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="text-muted-foreground size-5 animate-spin" />
        </div>
      ) : bytes && bytes.byteLength === 0 ? (
        <div className="text-muted-foreground flex flex-1 items-center justify-center text-xs">
          空文件
        </div>
      ) : (
        <div className="min-h-0 flex-1">
          <HexEditor
            key={`${file.id}:${offset}`}
            path={file.full_name}
            value={dump}
          />
        </div>
      )}
    </div>
  )
}

function HexEditor({ path, value }: { path: string; value: string }) {
  const dark = useIsDark()
  const { font } = useTheme()

  return (
    <Editor
      path={`hex:${path}`}
      language="hexdump"
      value={value}
      theme={dark ? "linear-hex" : "light"}
      beforeMount={(monaco) => {
        if (!monaco.languages.getLanguages().some((item: { id: string }) => item.id === "hexdump")) {
          monaco.languages.register({ id: "hexdump" })
          monaco.languages.setMonarchTokensProvider("hexdump", {
            tokenizer: {
              root: [
                [/^[0-9a-f]{8}/, "hex.address"],
                [/\|.*\|$/, "hex.ascii"],
                [/[0-9a-f]{2}/, "hex.byte"],
              ],
            },
          })
        }
        monaco.editor.defineTheme("linear-hex", {
          base: "vs-dark",
          inherit: true,
          rules: [
            { token: "hex.address", foreground: "6b7280" },
            { token: "hex.ascii", foreground: "8a8f98" },
          ],
          colors: {
            "editor.background": "#0f1011",
            "editorGutter.background": "#0f1011",
          },
        })
      }}
      onMount={(_, monaco) => {
        monaco.editor.setTheme(dark ? "linear-hex" : "light")
      }}
      options={{
        readOnly: true,
        domReadOnly: true,
        minimap: { enabled: false },
        lineNumbers: "off",
        glyphMargin: false,
        folding: false,
        renderLineHighlight: "none",
        fontSize: 13,
        fontFamily: getMonacoFontFamily(font),
        scrollBeyondLastLine: false,
        automaticLayout: true,
        wordWrap: "off",
      }}
      height="100%"
    />
  )
}

function toHexDump(bytes: Uint8Array, base: number): string {
  const lines: string[] = []
  for (let i = 0; i < bytes.length; i += 16) {
    const slice = bytes.subarray(i, i + 16)
    const address = (base + i).toString(16).padStart(8, "0")
    const hex = Array.from(slice, (byte) => byte.toString(16).padStart(2, "0"))
      .join(" ")
      .padEnd(47, " ")
    const ascii = Array.from(slice, (byte) =>
      byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : "."
    ).join("")
    lines.push(`${address}  ${hex}  |${ascii}|`)
  }
  return lines.join("\n")
}

function isBinaryText(text: string): boolean {
  if (!text) return false
  const sample = text.slice(0, 4096)
  let suspicious = 0
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i)
    if (code === 0) return true
    if (code === 0xfffd || code < 9 || (code > 13 && code < 32)) {
      suspicious += 1
    }
  }
  return suspicious / sample.length > 0.1
}
