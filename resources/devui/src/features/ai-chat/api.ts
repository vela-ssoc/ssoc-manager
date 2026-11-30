import { getToken } from "@/lib/http"

const CHAT_PATH = "/api/v3/sse/ai-chat/run"

export interface AgUiMessage {
  id: string
  role: "user" | "assistant"
  name?: string
  content: string
}

export interface RunAgentInput {
  threadId: string
  runId: string
  model: string
  messages: AgUiMessage[]
  tools: unknown[]
  context: unknown[]
  state: Record<string, unknown>
  forwardedProps: Record<string, unknown>
}

export interface AgUiEvent {
  type: string
  [key: string]: unknown
}

export type AgUiHandler = (event: AgUiEvent) => void

export async function streamAgent(
  input: RunAgentInput,
  onEvent: AgUiHandler,
  signal?: AbortSignal
) {
  const token = getToken()
  const response = await fetch(CHAT_PATH, {
    method: "POST",
    headers: {
      Accept: "text/event-stream",
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
      ...(token ? { Authorization: token } : {}),
    },
    body: JSON.stringify({
      protocolVersion: "1.0",
      ...input,
    }),
    signal,
  })

  if (!response.ok || !response.body) {
    throw new Error(await errorMessage(response))
  }

  const contentType = response.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase()
  if (contentType !== "text/event-stream") {
    throw new Error("AI 服务未返回事件流")
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let separator = /\r?\n\r?\n/.exec(buffer)
      while (separator) {
        dispatch(buffer.slice(0, separator.index), onEvent)
        buffer = buffer.slice(separator.index + separator[0].length)
        separator = /\r?\n\r?\n/.exec(buffer)
      }
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined)
    throw error
  } finally {
    reader.releaseLock()
  }
}

function dispatch(chunk: string, onEvent: AgUiHandler) {
  const data: string[] = []
  for (const raw of chunk.split("\n")) {
    const line = raw.replace(/\r$/, "")
    if (!line.startsWith("data:")) continue
    data.push(line.slice(5).replace(/^ /, ""))
  }
  if (!data.length) return

  const payload = data.join("\n")
  if (!payload) return
  try {
    const event = JSON.parse(payload) as AgUiEvent
    if (event && typeof event.type === "string") onEvent(event)
  } catch {
    throw new Error("AI 返回了无法解析的事件数据")
  }
}

async function errorMessage(response: Response) {
  try {
    const payload = (await response.json()) as {
      detail?: string
      title?: string
    }
    const text = payload?.detail || payload?.title
    if (text) return text
  } catch {
    return `AI 对话请求失败（${response.status}）`
  }
  return `AI 对话请求失败（${response.status}）`
}
