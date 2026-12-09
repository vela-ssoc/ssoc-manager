import { useMemo, useState, type Ref } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"

import { cn } from "@/lib/utils"

export function MarkdownPreview({
  content,
  containerRef,
}: {
  content: string
  containerRef?: Ref<HTMLDivElement>
}) {
  return (
    <div ref={containerRef} className="markdown-body h-full overflow-auto p-4">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
    </div>
  )
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ",") {
      row.push(cell)
      cell = ""
    } else if (ch === "\n") {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else if (ch === "\r") {
      // 跳过 \r
    } else {
      cell += ch
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }

  // 去除末尾空行
  while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
    rows.pop()
  }
  return rows
}

export function CsvTable({ content }: { content: string }) {
  const rows = useMemo(() => parseCsv(content), [content])
  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
        空文件
      </div>
    )
  }

  const header = rows[0]
  const body = rows.slice(1)
  const hasHeader = header.length > 0

  return (
    <div className="h-full overflow-auto p-1">
      <table className="w-full border-collapse text-xs">
        <tbody>
          {hasHeader && (
            <tr>
              {header.map((cell, i) => (
                <th
                  key={i}
                  className="bg-muted/50 sticky top-0 border px-2 py-1 text-left font-semibold whitespace-nowrap"
                >
                  {cell}
                </th>
              ))}
            </tr>
          )}
          {body.map((row, ri) => (
            <tr key={ri} className="hover:bg-accent/40">
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  className="max-w-80 truncate border px-2 py-1 whitespace-nowrap"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface JsonlRow {
  line: number
  text: string
  valid: boolean
}

function parseJsonl(content: string): JsonlRow[] {
  const rows: JsonlRow[] = []
  content.split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return
    try {
      const value = JSON.parse(raw)
      rows.push({
        line: index + 1,
        text: JSON.stringify(value, null, 2),
        valid: true,
      })
    } catch {
      rows.push({ line: index + 1, text: raw, valid: false })
    }
  })
  return rows
}

export function JsonlPreview({ content }: { content: string }) {
  const rows = useMemo(() => parseJsonl(content), [content])

  if (rows.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
        空文件
      </div>
    )
  }

  return (
    <div className="h-full overflow-auto">
      {rows.map((row) => (
        <JsonlLine key={row.line} row={row} />
      ))}
    </div>
  )
}

function JsonlLine({ row }: { row: JsonlRow }) {
  const [open, setOpen] = useState(false)
  const collapsible = row.text.length > 240 || row.text.split("\n").length > 4

  return (
    <div className="hover:bg-muted/30 flex gap-3 border-b border-border/60 px-3 py-1.5 last:border-b-0">
      <span className="text-muted-foreground/70 w-8 shrink-0 text-right font-mono text-[10px] leading-5 tabular-nums select-none">
        {row.line}
      </span>
      <div className="min-w-0 flex-1">
        <pre
          className={cn(
            "font-mono text-[11px] leading-5 break-all whitespace-pre-wrap",
            row.valid ? "text-foreground" : "text-amber-600 dark:text-amber-400",
            collapsible && !open && "line-clamp-4"
          )}
        >
          {row.text}
        </pre>
        {collapsible && (
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground mt-0.5 text-[10px]"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "收起" : "展开"}
          </button>
        )}
      </div>
      {!row.valid && (
        <span className="text-amber-600 dark:text-amber-400 shrink-0 text-[10px]">
          无效 JSON
        </span>
      )}
    </div>
  )
}
