import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "@/lib/toast"
import { ExternalLink, Network, Pencil, Plus, Search, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { formatDateTime } from "@/lib/format"
import { TooltipHint } from "@/components/tooltip-hint"
import { reverseProxyApi } from "@/features/reverse-proxy/api"
import { ReverseProxyDialog } from "@/features/reverse-proxy/proxy-dialog"
import type { ReverseProxy, ReverseProxyForm } from "@/features/reverse-proxy/types"

export function ReverseProxiesPage() {
  const [records, setRecords] = useState<ReverseProxy[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ReverseProxy | undefined>()
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ReverseProxy | null>(null)
  const [deleting, setDeleting] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await reverseProxyApi.list()
      setRecords(result.records ?? [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载反向代理失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return records
    return records.filter((item) =>
      [item.name, item.location, item.upstream].some((value) =>
        value.toLowerCase().includes(keyword)
      )
    )
  }, [query, records])

  const save = async (form: ReverseProxyForm) => {
    setSubmitting(true)
    try {
      if (editing) {
        await reverseProxyApi.update(form)
        toast.success("反向代理已更新")
      } else {
        await reverseProxyApi.create(form)
        toast.success("反向代理已创建")
      }
      setDialogOpen(false)
      setEditing(undefined)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存反向代理失败")
    } finally {
      setSubmitting(false)
    }
  }

  const remove = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await reverseProxyApi.remove(deleteTarget.location)
      toast.success("反向代理已删除")
      setDeleteTarget(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "删除反向代理失败")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-72 max-w-full">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            value={query}
            placeholder="搜索名称、路径或上游"
            className="h-7 pl-9"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(undefined)
            setDialogOpen(true)
          }}
        >
          <Plus /> 新建
        </Button>
        <span className="text-muted-foreground ml-auto inline-flex h-6 items-center rounded-md border px-2 text-[11px] tabular-nums">
          {loading ? "加载中…" : `共 ${records.length} 条`}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable]">
        {loading && records.length === 0 ? (
          <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
            加载中…
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3 text-xs">
            <span className="bg-muted/40 grid size-10 place-items-center rounded-md border">
              <Network className="size-5 opacity-60" />
            </span>
            <span>{records.length === 0 ? "暂无反向代理" : "没有匹配项"}</span>
          </div>
        ) : (
          <div className="bg-card overflow-x-auto rounded-lg border">
            <div className="min-w-[880px]">
              <div className="text-muted-foreground grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_8.5rem_8.5rem_3.5rem] items-center gap-3 border-b px-4 py-2 text-[10px] font-medium">
                <span>名称 / 路径</span>
                <span>上游</span>
                <span>Header</span>
                <span>启用节点</span>
                <span>更新时间</span>
                <span className="text-right">操作</span>
              </div>
              <div className="divide-y">
                {filtered.map((item) => {
                  const headers = Object.entries(item.header ?? {})
                  return (
                    <div
                      key={item.location}
                      className="group hover:bg-accent/40 grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_8.5rem_8.5rem_3.5rem] items-center gap-3 px-4 py-2.5 transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="bg-muted/40 text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md border">
                          <Network className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <TooltipHint content={item.name}>
                            <div className="truncate text-[13px] font-medium">
                              {item.name}
                            </div>
                          </TooltipHint>
                          <div className="text-muted-foreground truncate font-mono text-[10px]">
                          /{item.location}
                          </div>
                        </div>
                      </div>

                      <TooltipHint content={item.upstream}>
                        <span className="text-muted-foreground min-w-0 truncate font-mono text-[11px]">
                          {item.upstream}
                        </span>
                      </TooltipHint>

                      <div className="min-w-0">
                        {headers.length ? (
                          <TooltipHint
                            content={headers
                              .map(([key, value]) => `${key}: ${value}`)
                              .join("\n")}
                          >
                            <div className="flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
                              {headers.slice(0, 2).map(([key]) => (
                                <span
                                  key={key}
                                  className="bg-muted/40 text-muted-foreground inline-flex h-5 max-w-24 shrink-0 items-center truncate rounded border px-1.5 font-mono text-[10px]"
                                >
                                  {key}
                                </span>
                              ))}
                              {headers.length > 2 && (
                                <span className="text-muted-foreground inline-flex h-5 shrink-0 items-center rounded border px-1.5 text-[10px]">
                                +{headers.length - 2}
                                </span>
                              )}
                            </div>
                          </TooltipHint>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {item.manager && (
                          <TooltipHint content="在新标签页打开">
                            <a
                              href={`${window.location.origin}/api/v3/reverse/${item.location}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-muted-foreground hover:text-foreground inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[10px] transition-colors"
                              onClick={(e) => e.stopPropagation()}
                            >
                            中心端
                              <ExternalLink className="size-2.5" />
                            </a>
                          </TooltipHint>
                        )}
                        {item.broker && (
                          <span className="text-muted-foreground inline-flex h-5 items-center rounded border px-1.5 text-[10px]">
                          中继节点
                          </span>
                        )}
                        {!item.manager && !item.broker && (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </div>

                      <span className="text-muted-foreground text-[10px] tabular-nums">
                        {formatDateTime(item.updated_at)}
                      </span>

                      <div className="flex justify-end gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                        <TooltipHint content="编辑">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label="编辑"
                            onClick={() => {
                              setEditing(item)
                              setDialogOpen(true)
                            }}
                          >
                            <Pencil />
                          </Button>
                        </TooltipHint>
                        <TooltipHint content="删除">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-red-600 dark:hover:text-red-400 size-7"
                            aria-label="删除"
                            onClick={() => setDeleteTarget(item)}
                          >
                            <Trash2 />
                          </Button>
                        </TooltipHint>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <ReverseProxyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        initial={editing}
        submitting={submitting}
        onSubmit={save}
      />

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>删除反向代理</DialogTitle>
            <DialogDescription>
              确定删除「{deleteTarget?.name}」({deleteTarget?.location})？
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              取消
            </Button>
            <Button variant="destructive" disabled={deleting} onClick={remove}>
              {deleting ? "删除中…" : "删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
