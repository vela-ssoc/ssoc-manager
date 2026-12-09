import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { formatDuration } from "@/lib/format"
import { cn } from "@/lib/utils"
import { redisConfigApi } from "./api"

const SECTIONS = [
  "server",
  "clients",
  "memory",
  "persistence",
  "threads",
  "stats",
  "replication",
  "cpu",
  "commandstats",
  "latencystats",
  "sentinel",
  "cluster",
  "modules",
  "keyspace",
  "keysizes",
  "errorstats",
  "hotkeys",
]

interface StatItem {
  label: string
  value?: string
  sub?: string
}

interface InfoSection {
  name: string
  entries: Array<[string, string]>
}

export function RedisInfoPanel() {
  const [raw, setRaw] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [active, setActive] = useState("")

  const requestId = useRef(0)
  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError("")
    try {
      const res = await redisConfigApi.info(SECTIONS)
      if (id !== requestId.current) return
      const text = res?.data
      setRaw(typeof text === "string" ? text : "")
    } catch (err) {
      if (id !== requestId.current) return
      setRaw("")
      setError(err instanceof Error ? err.message : "读取 Redis 运行信息失败")
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const sections = parseSections(raw)
  const info = parseInfoMap(raw)
  const stats = buildStats(info)
  const current =
    sections.find((section) => section.name === active) ?? sections[0]

  if (loading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center gap-1.5 px-4 py-10 text-xs">
        <Loader2 className="size-3.5 animate-spin" />
        正在读取 Redis 运行信息…
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-4">
        <div className="border-destructive/30 bg-destructive/5 text-destructive flex items-center gap-2 rounded-md border px-3 py-2 text-xs">
          <TriangleAlert className="size-3.5 shrink-0" />
          <span className="min-w-0 break-all">{error}</span>
        </div>
        <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
          重试
        </Button>
      </div>
    )
  }

  if (sections.length === 0) {
    return (
      <div className="text-muted-foreground px-4 py-10 text-center text-xs">
        暂无运行信息
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        {stats.map((item) => (
          <StatTile key={item.label} {...item} />
        ))}
      </div>

      <div className="bg-card flex min-h-0 flex-1 overflow-hidden rounded-lg border">
        <aside className="w-44 shrink-0 overflow-y-auto border-r p-1.5">
          {sections.map((section) => {
            const selected = section.name === current?.name
            return (
              <button
                key={section.name}
                type="button"
                aria-pressed={selected}
                className={cn(
                  "mb-0.5 flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                  selected
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/50"
                )}
                onClick={() => setActive(section.name)}
              >
                <span className="min-w-0 truncate">{section.name}</span>
                <span className="text-[10px] tabular-nums opacity-70">
                  {section.entries.length}
                </span>
              </button>
            )
          })}
        </aside>

        <div className="min-w-0 flex-1 overflow-auto">
          {current && (
            <div>
              {current.entries.map(([key, value], index) => (
                <div
                  key={key}
                  className={cn(
                    "grid grid-cols-[42%_58%] items-start px-3 py-1.5 text-xs",
                    index > 0 && "border-t"
                  )}
                >
                  <span className="min-w-0 truncate pr-2 font-mono">{key}</span>
                  <span className="min-w-0 font-mono break-all whitespace-pre-wrap">
                    {value || "—"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function StatTile({ label, value, sub }: StatItem) {
  return (
    <div className="bg-card rounded-lg border px-3 py-2.5">
      <div className="text-muted-foreground text-[10px] tracking-wide">{label}</div>
      <div
        className="mt-1 truncate text-[17px] leading-6 font-semibold tabular-nums"
        title={value}
      >
        {value && value.trim() ? value : "—"}
      </div>
      <div className="text-muted-foreground/80 mt-0.5 h-3.5 truncate text-[10px]">
        {sub || ""}
      </div>
    </div>
  )
}

function buildStats(info: Record<string, string>): StatItem[] {
  const num = (key: string) => {
    const value = Number(info[key])
    return Number.isFinite(value) ? value : undefined
  }
  const int = (key: string) => {
    const value = num(key)
    return value === undefined ? undefined : value.toLocaleString("zh-CN")
  }

  const uptime = num("uptime_in_seconds")
  const keyspace = parseKeyspace(info)
  const usedMemory = info.used_memory_human
  const memoryMax =
    info.maxmemory_human && info.maxmemory_human !== "0B"
      ? info.maxmemory_human
      : "未限制"
  const frag = num("mem_fragmentation_ratio")
  const hits = num("keyspace_hits")
  const misses = num("keyspace_misses")
  const inKbps = num("instantaneous_input_kbps")
  const outKbps = num("instantaneous_output_kbps")
  const slaves = num("connected_slaves")

  const roleSub = [
    info.tcp_port ? `端口 ${info.tcp_port}` : undefined,
    info.master_link_status
      ? `复制 ${info.master_link_status}`
      : slaves !== undefined
        ? `${slaves} 个从节点`
        : undefined,
  ]
    .filter(Boolean)
    .join(" · ")

  return [
    {
      label: "版本",
      value: info.redis_version,
      sub:
        uptime !== undefined
          ? `已运行 ${formatDuration(uptime)}`
          : info.redis_mode,
    },
    {
      label: "节点角色",
      value: info.role ? info.role.toUpperCase() : undefined,
      sub: roleSub || info.redis_mode,
    },
    {
      label: "客户端连接",
      value: int("connected_clients"),
      sub: `阻塞 ${int("blocked_clients") ?? 0}`,
    },
    {
      label: "内存使用",
      value: usedMemory,
      sub: `上限 ${memoryMax}`,
    },
    {
      label: "内存碎片率",
      value: frag !== undefined ? frag.toFixed(2) : undefined,
      sub: info.used_memory_peak_human
        ? `峰值 ${info.used_memory_peak_human}`
        : undefined,
    },
    {
      label: "命中率",
      value: hitRate(info),
      sub:
        hits !== undefined && misses !== undefined
          ? `命中 ${hits.toLocaleString("zh-CN")} · 未命中 ${misses.toLocaleString("zh-CN")}`
          : undefined,
    },
    {
      label: "键总数",
      value:
        keyspace.keys !== undefined
          ? keyspace.keys.toLocaleString("zh-CN")
          : undefined,
      sub:
        keyspace.expires !== undefined
          ? `过期 ${keyspace.expires.toLocaleString("zh-CN")} · 驱逐 ${int("evicted_keys") ?? 0}`
          : undefined,
    },
    {
      label: "每秒命令",
      value: int("instantaneous_ops_per_sec"),
      sub:
        inKbps !== undefined || outKbps !== undefined
          ? `入 ${inKbps ?? 0} · 出 ${outKbps ?? 0} KB/s`
          : undefined,
    },
  ]
}

function parseKeyspace(info: Record<string, string>) {
  let keys = 0
  let expires = 0
  let found = false
  for (const [name, value] of Object.entries(info)) {
    if (!/^db\d+$/.test(name)) continue
    for (const part of value.split(",")) {
      const [key, raw] = part.split("=")
      if (key === "keys") {
        keys += Number(raw) || 0
        found = true
      } else if (key === "expires") {
        expires += Number(raw) || 0
      }
    }
  }
  return found ? { keys, expires } : {}
}

function parseInfoMap(text: string): Record<string, string> {
  const ret: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const index = trimmed.indexOf(":")
    if (index <= 0) continue
    ret[trimmed.slice(0, index)] = trimmed.slice(index + 1)
  }
  return ret
}

function hitRate(info: Record<string, string>): string | undefined {
  const hits = Number(info.keyspace_hits)
  const misses = Number(info.keyspace_misses)
  const total = hits + misses
  if (!Number.isFinite(total) || total <= 0) return undefined
  return `${((hits / total) * 100).toFixed(1)}%`
}

const SECTION_ORDER = new Map(
  SECTIONS.map((name, index) => [name.toLowerCase(), index] as const)
)

function orderSections(list: InfoSection[]): InfoSection[] {
  return [...list].sort((a, b) => {
    const ai = SECTION_ORDER.get(a.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    const bi = SECTION_ORDER.get(b.name.toLowerCase()) ?? Number.MAX_SAFE_INTEGER
    return ai - bi
  })
}

function parseSections(text: string): InfoSection[] {
  const sections: InfoSection[] = []
  let current: InfoSection | null = null

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (trimmed.startsWith("#")) {
      current = { name: trimmed.replace(/^#+\s*/, ""), entries: [] }
      sections.push(current)
      continue
    }
    if (!current) continue
    const index = trimmed.indexOf(":")
    if (index <= 0) continue
    current.entries.push([trimmed.slice(0, index), trimmed.slice(index + 1)])
  }

  return orderSections(
    sections.filter((section) => section.entries.length > 0)
  )
}