import { useCallback, useEffect, useState } from "react"
import { Loader2, RefreshCw, Route as RouteIcon } from "lucide-react"
import { toast } from "@/lib/toast"

import { Button } from "@/components/ui/button"
import { SectionPanel } from "@/components/section-panel"
import { TooltipHint } from "@/components/tooltip-hint"
import { cn } from "@/lib/utils"
import { centralApi } from "./api"
import type { RouteInfo } from "./types"

const METHOD_ORDER = ["GET", "POST", "PUT", "PATCH", "DELETE"]

function sortRoutes(routes: RouteInfo[]): RouteInfo[] {
  const rank = (method: string) => {
    const index = METHOD_ORDER.indexOf(method)
    return index >= 0 ? index : METHOD_ORDER.length
  }
  return [...routes].sort(
    (a, b) => rank(a.method) - rank(b.method) || a.path.localeCompare(b.path)
  )
}

export function CentralRoutes({ kind }: { kind: "brokers" | "exposes" }) {
  const [routes, setRoutes] = useState<RouteInfo[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result =
        kind === "brokers" ? await centralApi.brokerRoutes() : await centralApi.exposeRoutes()
      setRoutes(sortRoutes(result.records ?? []))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载接口列表失败")
    } finally {
      setLoading(false)
    }
  }, [kind])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="flex w-full flex-col gap-3">
      <SectionPanel
        icon={RouteIcon}
        title={kind === "brokers" ? "中继节点侧接口" : "用户侧接口"}
        description={`共 ${routes.length} 个`}
        actions={
          <TooltipHint content="刷新">
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground size-6"
              aria-label="刷新"
              disabled={loading}
              onClick={() => void load()}
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </TooltipHint>
        }
        bodyClassName="p-0"
      >
        {loading && routes.length === 0 ? (
          <div className="text-muted-foreground flex items-center gap-2 px-3 py-6 text-xs">
            <Loader2 className="size-3.5 animate-spin" />
            正在加载接口列表…
          </div>
        ) : routes.length === 0 ? (
          <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 py-10 text-xs">
            <RouteIcon className="size-6 opacity-40" />
            <span>暂无接口</span>
          </div>
        ) : (
          <div className="max-h-[calc(100vh-14rem)] overflow-auto">
            <table className="w-full table-fixed text-xs">
              <thead className="bg-card sticky top-0 z-10">
                <tr className="text-muted-foreground border-b text-[10px]">
                  <th className="w-28 px-3 py-1.5 text-left font-medium">方法</th>
                  <th className="px-3 py-1.5 text-left font-medium">路径</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((route, index) => (
                  <tr
                    key={`${route.method}-${route.path}-${index}`}
                    className="hover:bg-muted/30 border-b last:border-b-0"
                  >
                    <td className="px-3 py-1.5">
                      <span className={cn("font-mono font-semibold", methodClass(route.method))}>
                        {route.method}
                      </span>
                    </td>
                    <td className="px-3 py-1.5">
                      <TooltipHint content={route.path}>
                        <div className="truncate font-mono">{route.path}</div>
                      </TooltipHint>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionPanel>
    </div>
  )
}

function methodClass(method: string): string {
  if (method === "GET") return "text-green-600 dark:text-green-400"
  if (method === "POST") return "text-blue-600 dark:text-blue-400"
  if (method === "PUT" || method === "PATCH") return "text-orange-500"
  if (method === "DELETE") return "text-destructive"

  return "text-muted-foreground"
}