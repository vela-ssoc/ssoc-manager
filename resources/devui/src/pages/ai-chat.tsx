import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import type { ActionPayload } from "@a2ui/web_core"
import type { AgentToRendererMessage } from "@a2ui/web_core/v1_0"
import {
  ArrowUp,
  Loader2,
  Plus,
  Settings2,
  Sparkles,
  Square,
  TriangleAlert,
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
import { aiChatModelApi } from "@/features/ai-chat-model/api"
import type {
  ChatTurn,
  ChatUIBlock,
} from "@/features/ai-chat/types"

const MODEL_STORAGE_KEY = "devui.ai-chat.model"

const SUGGESTIONS = [
  "生成一个 SOC 运营概览仪表盘",
  "用柱状图展示近 7 天告警趋势",
  "做一个探针在线率的指标卡片",
  "创建一个安全事件详情页",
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
        turn.role === "user" || (turn.status === "done" && Boolean(turn.wire))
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
  const [sid, setSid] = useState(newID)
  const [streaming, setStreaming] = useState(false)
  const [models, setModels] = useState<string[]>([])
  const [modelsLoaded, setModelsLoaded] = useState(false)
  const [model, setModel] = useState(readStoredModel)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    let cancelled = false
    aiChatModelApi
      .models()
      .then((data) => {
        if (cancelled) return
        const list = Array.from(
          new Set((data.records ?? []).filter(Boolean))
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

  const patchBlock = (
    turnID: string,
    blockID: string,
    updater: (block: ChatUIBlock) => ChatUIBlock
  ) => {
    patchTurn(turnID, (turn) => ({
      ...turn,
      blocks: turn.blocks.map((block) =>
        block.id === blockID ? updater(block) : block
      ),
    }))
  }

  const upsertSurface = (
    turnID: string,
    blockID: string,
    messages: AgentToRendererMessage[]
  ) => {
    patchTurn(turnID, (turn) => {
      const existing = turn.blocks.find((block) => block.id === blockID)
      if (existing) {
        return {
          ...turn,
          blocks: turn.blocks.map((block) =>
            block.id === blockID
              ? { ...block, messages, revision: block.revision + 1 }
              : block
          ),
        }
      }
      const block: ChatUIBlock = {
        id: blockID,
        kind: "ui",
        messages,
        revision: 0,
      }
      return { ...turn, blocks: [...turn.blocks, block] }
    })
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
    const activityIDs = new Set<string>()
    let terminal = false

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
                const ops = content.a2ui_operations as AgentToRendererMessage[]
                activityIDs.add(activityID)
                rememberSurfaces(ops, history)
                upsertSurface(assistantID, activityID, ops)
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
              rememberSurfaces(added, history)
              patchBlock(assistantID, event.messageId, (block) => ({
                ...block, messages: [...block.messages, ...added],
              }))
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
              const wire = [...history.values()].join("\n\n").slice(0, 4000)
              patchTurn(assistantID, (turn) => ({
                ...turn,
                status: wire ? "done" : "error",
                wire,
                error: wire ? undefined : "本轮未收到 A2UI 画布，请重试。",
              }))
              return
            }
          }
        },
        controller.signal
      )
      if (!terminal && !controller.signal.aborted) throw new Error("聊天连接提前结束，请重试。")
      if (controller.signal.aborted) patchTurn(assistantID, (turn) => ({ ...turn, status: "done" }))
    } catch (err) {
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
      { id: userID, role: "user", content: query },
    ]

    setInput("")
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
    setSid(newID())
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
            <Textarea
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
      <div className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-lg">
        <Sparkles className="size-6" />
      </div>
      <div className="grid gap-1">
        <h3 className="text-base font-semibold">SOC 智能助手</h3>
        <p className="text-muted-foreground text-xs">
          用自然语言描述界面，Agent 会实时生成可交互的 A2UI 画布
        </p>
      </div>
      <div className="grid w-full max-w-lg gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((text) => (
          <button
            key={text}
            type="button"
            className="bg-card hover:bg-accent/60 rounded-md border px-3 py-2 text-left text-xs leading-relaxed transition-colors"
            onClick={() => onPick(text)}
          >
            {text}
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
      <span>正在生成画布…</span>
      <span className="tabular-nums opacity-60">{seconds}s</span>
    </div>
  )
}

function TurnView({
  turn,
  onAction,
}: {
  turn: ChatTurn
  onAction: (action: ActionPayload) => void
}) {
  if (turn.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="bg-primary text-primary-foreground max-w-2xl rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap">
          {turn.content}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {turn.blocks.map((block) => (
        <A2uiMessages
          key={`${block.id}-${block.revision}`}
          messages={block.messages}
          onAction={onAction}
        />
      ))}
      {turn.status === "streaming" && <StreamingHint />}
      {turn.error && (
        <div className="border-destructive/30 bg-destructive/5 text-destructive flex max-w-3xl items-start gap-2 rounded-md border px-3 py-2 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>{turn.error}</span>
        </div>
      )}
    </div>
  )
}
