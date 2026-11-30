import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import type { ActionPayload } from "@a2ui/web_core"
import type { AgentToRendererMessage } from "@a2ui/web_core/v1_0"
import {
  Activity,
  ArrowRight,
  ArrowUp,
  Building2,
  History,
  Loader2,
  Network,
  Plus,
  Reply,
  Settings2,
  Sparkles,
  Square,
  TriangleAlert,
  X,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"
import { streamAgent } from "@/features/ai-chat/api"
import type { AgUiEvent, AgUiMessage } from "@/features/ai-chat/api"
import { A2uiMessages } from "@/features/ai-chat/a2ui-renderer"
import { applySurfaceEvent, chartSurfaceID, surfaceAnchor } from "@/features/ai-chat/surface-blocks"
import { ThinkingView } from "@/features/ai-chat/thinking"
import { aiChatModelApi } from "@/features/ai-chat-model/api"
import type { ChatTurn } from "@/features/ai-chat/types"

const MODEL_STORAGE_KEY = "devui.ai-chat.model"

const SUGGESTIONS = [
  {
    title: "排查长时间离线探针",
    prompt: "找出当前离线超过 24 小时的探针，按所属中继节点汇总，并列出离线时间最长的 10 个。",
    detail: "优先定位长时间未恢复的设备",
    icon: Activity,
  },
  {
    title: "分析探针频繁断连",
    prompt: "统计近 7 天断开连接次数最多的 10 个探针，列出断开次数、最近断开时间和所属中继节点。",
    detail: "定位连接不稳定的探针",
    icon: History,
  },
  {
    title: "检查探针覆盖缺口",
    prompt: "检查 CMDB 中已登记但未安装 SSOC 探针的服务器，按部门统计数量并列出资产名称和 IP。",
    detail: "发现尚未纳管的服务器资产",
    icon: Building2,
  },
  {
    title: "巡检离线中继节点",
    prompt: "检查当前中继节点状态，列出离线节点的名称、标识和最近心跳时间。",
    detail: "聚焦需要处理的离线节点",
    icon: Network,
  },
]

function newID() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function readStoredModel() {
  try {
    return localStorage.getItem(MODEL_STORAGE_KEY) ?? ""
  } catch {
    return ""
  }
}

function historyMessages(turns: ChatTurn[]): AgUiMessage[] {
  return turns
    .filter(
      (turn) =>
        turn.role === "user" ||
        ((turn.status === "done" || turn.status === "unconfirmed") && Boolean(turn.wire))
    )
    .map((turn) => ({
      id: turn.id,
      role: turn.role,
      content: turn.wire ?? turn.content,
    }))
}

function missingModelHint() {
  return "未配置可用模型，请在「配置管理 → 聊天模型」中完成配置。"
}

function rememberSurfaces(ops: AgentToRendererMessage[], history: Map<string, string>) {
  for (const op of ops) {
    if (!op || typeof op !== "object") continue
    if ("deleteSurface" in op && op.deleteSurface?.surfaceId) {
      const id = op.deleteSurface.surfaceId
      history.set(id, `已关闭画布 ${id}`)
      continue
    }
    const body = "updateComponents" in op ? op.updateComponents :
      "createSurface" in op ? op.createSurface :
        "updateDataModel" in op ? op.updateDataModel : undefined
    if (!body?.surfaceId) continue
    const id = body.surfaceId
    const components = "components" in body && Array.isArray(body.components) ? body.components : []
    const labels = components.flatMap((component) => {
      if (!component || typeof component !== "object") return []
      if (component.component === "DeviceStatusOverview" && typeof component.scope === "string" &&
        typeof component.online === "number" && typeof component.offline === "number") {
        const other = typeof component.other === "number" ? `，其他状态 ${component.other} 台` : ""
        return [`设备连接概览（${component.scope}）：在线 ${component.online} 台，离线 ${component.offline} 台${other}`]
      }
      if ("text" in component && typeof component.text === "string") return [component.text]
      if ("title" in component && typeof component.title === "string") return [component.title]
      return []
    }).slice(0, 8).join("\n").slice(0, 2000)
    if (labels || !history.has(id)) history.set(id, labels ? `画布 ${id}：\n${labels}` : `画布 ${id}`)
  }
}

function actionValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "boolean") return value ? "是" : "否"
  if (Array.isArray(value)) {
    return value.length ? value.map(actionValue).join("、") : "—"
  }
  const text =
    typeof value === "object" ? JSON.stringify(value) : String(value)
  return text.length > 120 ? `${text.slice(0, 120)}…` : text
}

function actionSummary(action: ActionPayload) {
  const name = action.userMessage?.trim() || action.name?.trim()
  const title = name ? `已提交：${name}` : "已提交界面操作"
  const lines = Object.entries(action.context ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}：${actionValue(value)}`)

  return lines.length ? [title, ...lines].join("\n") : title
}

export function AIChatPage() {
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [input, setInput] = useState("")
  const [selectedChart, setSelectedChart] = useState<string | undefined>()
  const [sid, setSid] = useState(newID)
  const [streaming, setStreaming] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [modelsLoaded, setModelsLoaded] = useState(false)
  const [model, setModel] = useState(readStoredModel)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    let cancelled = false
    aiChatModelApi
      .models()
      .then((data) => {
        if (cancelled) return
        const list = Array.from(
          new Set((data.records ?? []).map((entry) => entry.name).filter(Boolean))
        )
        setModels(list)
        setModel((prev) => {
          if (prev && list.includes(prev)) return prev
          return list[0] ?? ""
        })
      })
      .catch(() => {
        if (!cancelled) setModels([])
      })
      .finally(() => {
        if (!cancelled) setModelsLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    try {
      if (model) localStorage.setItem(MODEL_STORAGE_KEY, model)
      else localStorage.removeItem(MODEL_STORAGE_KEY)
    } catch {
      void 0
    }
  }, [model])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [turns])

  const patchTurn = (turnID: string, updater: (turn: ChatTurn) => ChatTurn) => {
    setTurns((prev) =>
      prev.map((turn) => (turn.id === turnID ? updater(turn) : turn))
    )
  }

  const run = async (messages: AgUiMessage[], assistantID: string) => {
    if (!model) {
      toast.error(missingModelHint())
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setStreaming(true)
    const history = new Map<string, string>()
    const activityIDs = new Set(turns.flatMap((turn) =>
      turn.blocks.flatMap((block) => block.kind === "ui" ? [block.id] : [])
    ))
    let terminal = false
    const surfaceSummary = () => [...history.values()].join("\n\n").slice(0, 4000)
    const applySurface = (id: string, operations: AgentToRendererMessage[], mode: "snapshot" | "delta") => {
      const last = operations.at(-1)
      if (!last || typeof last !== "object") return
      if ("deleteSurface" in last) {
        activityIDs.delete(id)
        setSelectedChart((selected) => selected === last.deleteSurface?.surfaceId ? undefined : selected)
      } else {
        activityIDs.add(id)
      }
      rememberSurfaces(operations, history)
      setTurns((prev) => applySurfaceEvent(prev, assistantID, id, operations, mode))
    }

    try {
      await streamAgent(
        {
          threadId: sid,
          runId: newID(),
          model,
          messages,
          tools: [],
          context: [],
          state: {},
          forwardedProps: {},
        },
        (event: AgUiEvent) => {
          if (controller.signal.aborted) return
          if (terminal) return
          switch (event.type) {
            case "REASONING_MESSAGE_START": {
              const id = event.messageId
              if (typeof id !== "string" || !id) return
              patchTurn(assistantID, (turn) => {
                if (turn.blocks.some((block) => block.kind === "thinking" && block.id === id)) return turn
                return {
                  ...turn,
                  blocks: [...turn.blocks, { id, kind: "thinking", text: "", done: false }],
                }
              })
              return
            }
            case "REASONING_MESSAGE_CONTENT":
            case "REASONING_MESSAGE_END": {
              const id = event.messageId
              if (typeof id !== "string" || !id) return
              const done = event.type === "REASONING_MESSAGE_END"
              const delta = typeof event.delta === "string" ? event.delta : ""
              if (!done && !delta) return
              patchTurn(assistantID, (turn) => ({
                ...turn,
                blocks: turn.blocks.map((block) =>
                  block.kind === "thinking" && block.id === id && !block.done
                    ? { ...block, text: block.text + (done ? "" : delta), done }
                    : block
                ),
              }))
              return
            }
            case "ACTIVITY_SNAPSHOT": {
              const activityID =
                typeof event.messageId === "string"
                  ? event.messageId
                  : ""
              if (!activityID) return
              if (event.activityType !== "a2ui-surface") return
              const content = event.content as
                | { a2ui_operations?: unknown }
                | undefined
              if (Array.isArray(content?.a2ui_operations)) {
                applySurface(activityID, content.a2ui_operations as AgentToRendererMessage[], "snapshot")
              }
              return
            }
            case "ACTIVITY_DELTA": {
              if (event.activityType !== "a2ui-surface" || typeof event.messageId !== "string") return
              if (!activityIDs.has(event.messageId) || !Array.isArray(event.patch)) return
              const added: AgentToRendererMessage[] = []
              for (const op of event.patch) {
                if (op?.op !== "add" || op.path !== "/a2ui_operations/-" || !op.value) return
                added.push(op.value as AgentToRendererMessage)
              }
              applySurface(event.messageId, added, "delta")
              return
            }
            case "RUN_ERROR": {
              terminal = true
              const rendered = event.code === "CHAT_ERROR_SURFACE" && history.size > 0
              const message =
                typeof event.message === "string"
                  ? event.message
                  : "AI 服务返回错误"
              patchTurn(assistantID, (turn) => ({
                ...turn,
                status: "error",
                error: rendered ? undefined : message,
              }))
              return
            }
            case "RUN_FINISHED": {
              terminal = true
              const wire = surfaceSummary()
              patchTurn(assistantID, (turn) => ({
                ...turn,
                status: wire ? "done" : "error",
                wire,
                error: wire ? undefined : "这次没有收到回复，请重试。",
              }))
              return
            }
          }
        },
        controller.signal
      )
      if (terminal) return
      if (controller.signal.aborted) {
        patchTurn(assistantID, (turn) => ({ ...turn, status: "done" }))
        return
      }
      const wire = surfaceSummary()
      patchTurn(assistantID, (turn) => ({
        ...turn,
        status: wire ? "unconfirmed" : "error",
        wire,
        error: wire ? undefined : "连接已结束，未收到回复。",
      }))
    } catch (err) {
      if (terminal) return
      const aborted =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      if (aborted) {
        patchTurn(assistantID, (turn) => ({ ...turn, status: "done" }))
      } else {
        const message =
          err instanceof Error ? err.message : "AI 对话请求失败"
        patchTurn(assistantID, (turn) => ({
          ...turn,
          status: "error",
          error: message,
        }))
      }
    } finally {
      abortRef.current = null
      setStreaming(false)
    }
  }

  const send = async (text?: string) => {
    const query = (text ?? input).trim()
    if (!query || streaming) return
    if (!model) {
      toast.error(missingModelHint())
      return
    }

    const userID = newID()
    const assistantID = newID()
    const userTurn: ChatTurn = {
      id: userID,
      role: "user",
      content: query,
      wire: selectedChart
        ? `${query}\n\n这条消息指向用户选择的已有图表：${JSON.stringify({ surfaceId: selectedChart })}。如果要求修改，请更新该图表，不要另建一张。`
        : undefined,
      blocks: [],
      status: "done",
    }
    const assistantTurn: ChatTurn = {
      id: assistantID,
      role: "assistant",
      content: "",
      blocks: [],
      status: "streaming",
    }
    const messages: AgUiMessage[] = [
      ...historyMessages(turns),
      { id: userID, role: "user", content: userTurn.wire ?? query },
    ]

    setInput("")
    setSelectedChart(undefined)
    stickToBottom.current = true
    setTurns((prev) => [...prev, userTurn, assistantTurn])
    await run(messages, assistantID)
  }

  const stop = () => {
    abortRef.current?.abort()
  }

  const reset = () => {
    if (streaming) stop()
    setTurns([])
    setInput("")
    setSelectedChart(undefined)
    setSid(newID())
  }

  const selectChart = (surfaceId: string) => {
    setSelectedChart(surfaceId)
    inputRef.current?.focus()
  }

  const locateSurface = (anchor: string) => {
    const target = document.getElementById(anchor)
    if (!target || !scrollRef.current?.contains(target)) return
    stickToBottom.current = false
    target.focus({ preventScroll: true })
    target.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    })
  }

  const performAction = (action: ActionPayload) => {
    if (streaming) {
      toast.error("请等待当前回复完成")
      return
    }
    const text = `A2UI user action:\n${JSON.stringify(action)}`
    const userID = newID()
    const assistantID = newID()
    const userTurn: ChatTurn = {
      id: userID,
      role: "user",
      content: actionSummary(action),
      wire: text,
      blocks: [],
      status: "done",
    }
    const assistantTurn: ChatTurn = {
      id: assistantID,
      role: "assistant",
      content: "",
      blocks: [],
      status: "streaming",
    }
    const messages: AgUiMessage[] = [
      ...historyMessages(turns),
      { id: userID, role: "user", name: "a2ui_action_context", content: text },
    ]
    setTurns((prev) => [...prev, userTurn, assistantTurn])
    void run(messages, assistantID)
  }

  const surfaceAnchors = new Set(turns.flatMap((turn) =>
    turn.blocks.flatMap((block) => block.kind === "ui" ? [surfaceAnchor(turn.id, block.id)] : [])
  ))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 py-2">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-2 2xl:max-w-7xl">
          <Sparkles className="text-muted-foreground size-4 shrink-0" />
          <h2 className="text-sm font-semibold">AI 助手</h2>
          <Badge variant="outline">实验性</Badge>
          <span className="min-w-0 flex-1" />
          <Button variant="outline" size="sm" onClick={reset}>
            <Plus /> 新会话
          </Button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        onScroll={(event) => {
          const el = event.currentTarget
          stickToBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-3 2xl:max-w-7xl">
          {turns.length === 0 ? (
            <EmptyState onPick={(text) => void send(text)} />
          ) : (
            turns.map((turn) => (
              <TurnView
                key={turn.id}
                turn={turn}
                onAction={performAction}
                onSelectChart={streaming ? undefined : selectChart}
                selectedChart={selectedChart}
                surfaceAnchors={surfaceAnchors}
                onLocateSurface={locateSurface}
              />
            ))
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4">
        <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl">
          {!modelsLoaded ? (
            <p className="text-muted-foreground mb-2 text-[11px]">
              正在加载可用模型…
            </p>
          ) : models.length === 0 ? (
            <div className="text-muted-foreground mb-2 flex items-center gap-2 text-[11px]">
              <TriangleAlert className="size-3.5" />
              未配置可用模型，请先在「配置管理 → 聊天模型」中完成配置。
              <Link
                to="/configs/ai-chat-model"
                className="text-primary inline-flex items-center gap-1 hover:underline"
              >
                <Settings2 className="size-3.5" /> 前往配置
              </Link>
            </div>
          ) : null}

          <div className="bg-card focus-within:border-ring/60 rounded-md border shadow-sm transition-colors">
            {selectedChart && (
              <div className="text-muted-foreground flex items-center gap-2 px-3.5 pt-2 text-xs">
                <Reply aria-hidden="true" className="size-3.5" />
                <span>正在询问选中的图表</span>
                <Button type="button" variant="ghost" size="icon" className="size-6" aria-label="取消选择图表"
                  onClick={() => setSelectedChart(undefined)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
            <Textarea
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              }}
              placeholder="请描述您的需求，Enter 发送，Shift + Enter 换行"
              className="max-h-40 min-h-16 resize-none border-0 bg-transparent px-3.5 py-3 text-sm shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center gap-2 px-2.5 pb-2.5">
              {models.length > 0 ? (
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger
                    size="sm"
                    className="text-muted-foreground h-7 w-auto gap-1 border-0 bg-transparent px-1.5 text-[11px] shadow-none focus-visible:ring-0"
                  >
                    <SelectValue placeholder="选择模型" />
                  </SelectTrigger>
                  <SelectContent>
                    {models.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="text-muted-foreground px-1.5 text-[11px]">
                  未配置模型
                </span>
              )}
              <span className="flex-1" />
              {streaming ? (
                <Button
                  size="icon"
                  className="size-7 rounded-full"
                  aria-label="停止生成"
                  onClick={stop}
                >
                  <Square className="size-3.5" />
                </Button>
              ) : (
                <Button
                  size="icon"
                  className="size-7 rounded-full"
                  aria-label="发送"
                  disabled={!input.trim() || !model}
                  onClick={() => void send()}
                >
                  <ArrowUp />
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-col items-center gap-5 py-10 text-center">
      <div className="bg-muted text-primary flex size-12 items-center justify-center rounded-md border">
        <Sparkles className="size-6" />
      </div>
      <div className="grid gap-1">
        <h3 className="text-lg font-semibold">你好，今天想了解什么？</h3>
        <p className="text-muted-foreground text-sm">
          点一个选项就能开始，也可以直接告诉我你想查什么。
        </p>
      </div>
      <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
        {SUGGESTIONS.map(({ title, prompt, detail, icon: Icon }) => (
          <button
            key={title}
            type="button"
            className="bg-card hover:border-input hover:bg-accent focus-visible:ring-ring flex items-center gap-3 rounded-md border px-3.5 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => onPick(prompt)}
          >
            <span className="bg-muted text-primary flex size-9 shrink-0 items-center justify-center rounded-md border">
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{title}</span>
              <span className="text-muted-foreground mt-0.5 block text-xs">{detail}</span>
            </span>
            <ArrowRight aria-hidden="true" className="text-muted-foreground size-3.5 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  )
}

function StreamingHint() {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setSeconds((prev) => prev + 1), 1000)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="text-muted-foreground flex items-center gap-2 text-xs">
      <Loader2 className="size-3.5 animate-spin" />
      <span>正在回复…</span>
      <span className="tabular-nums opacity-60">{seconds}s</span>
    </div>
  )
}

function TurnView({
  turn,
  onAction,
  onSelectChart,
  selectedChart,
  surfaceAnchors,
  onLocateSurface,
}: {
  turn: ChatTurn
  onAction: (action: ActionPayload) => void
  onSelectChart?: (surfaceId: string) => void
  selectedChart?: string
  surfaceAnchors: ReadonlySet<string>
  onLocateSurface: (anchor: string) => void
}) {
  if (turn.role === "user") {
    return (
      <div className="chat-user-turn">
        <span className="chat-user-label">你</span>
        <div className="chat-user-bubble">
          {turn.content}
        </div>
      </div>
    )
  }

  return (
    <article className="chat-assistant-card" aria-label="AI 助手回复">
      <header className="chat-assistant-header">
        <span className="chat-assistant-avatar" aria-hidden="true">
          <Sparkles className="size-4" />
        </span>
        <span className="text-sm font-semibold">AI 助手</span>
      </header>
      <div className="chat-assistant-body">
        {turn.blocks.map((block) => {
          if (block.kind === "thinking") {
            return <ThinkingView key={`thinking-${block.id}`} block={block} streaming={turn.status === "streaming"} />
          }
          const surfaceId = chartSurfaceID(block.messages)
          return (
            <div key={`ui-${block.id}`} id={surfaceAnchor(turn.id, block.id)} tabIndex={-1}
              role="group" aria-label={block.label}
              className="focus:outline-primary/70 flex scroll-m-4 flex-col gap-1 rounded-md focus:outline-2 focus:outline-offset-4">
              <A2uiMessages key={block.revision} messages={block.messages} onAction={onAction} />
              {surfaceId && (
                <Button type="button" variant="ghost" size="sm" className="chat-surface-action self-start"
                  aria-pressed={selectedChart === surfaceId} disabled={!onSelectChart} onClick={() => onSelectChart?.(surfaceId)}>
                  <Reply aria-hidden="true" /> {selectedChart === surfaceId ? "已选择这张图" : "询问这张图"}
                </Button>
              )}
            </div>
          )
        })}
        {Boolean(turn.earlierSurfaceChanges?.length) && (turn.status === "done" || turn.status === "unconfirmed") && (
          <div className="chat-surface-changes">
            <p role="status" className="text-muted-foreground">本轮对历史内容有更改</p>
            <ul className="chat-surface-changes-list">
              {turn.earlierSurfaceChanges?.map(({ anchor, label, kind }) => (
                <li key={anchor}>
                  {kind === "updated" && surfaceAnchors.has(anchor) ? (
                    <button type="button" className="text-primary inline-flex items-center gap-1 rounded-sm text-left underline underline-offset-2 focus-visible:outline-2"
                      aria-controls={anchor} onClick={() => onLocateSurface(anchor)}>
                      <span className="wrap-anywhere">{label}</span>
                      <ArrowUp aria-hidden="true" className="size-3 shrink-0" />
                    </button>
                  ) : (
                    <span className="text-muted-foreground wrap-anywhere">
                      {kind === "removed" ? "已移除：" : ""}{label}{kind === "updated" ? "（已不在对话中）" : ""}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {turn.status === "streaming" && <StreamingHint />}
        {turn.status === "unconfirmed" && (
          <p role="status" className="text-muted-foreground text-xs">
            服务端未确认本轮回复已完成。
          </p>
        )}
        {turn.error && (
          <div className="chat-assistant-error">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{turn.error}</span>
          </div>
        )}
      </div>
    </article>
  )
}
