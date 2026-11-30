import type { AgentToRendererMessage } from "@a2ui/web_core/v1_0"

export type ChatRole = "user" | "assistant"

export type ChatStatus = "streaming" | "done" | "unconfirmed" | "error"

export type ChatToolStatus = "running" | "done" | "error"

export interface ChatTextBlock {
  id: string
  kind: "text"
  text: string
}

export interface ChatUIBlock {
  id: string
  kind: "ui"
  label: string
  revision: number
  messages: AgentToRendererMessage[]
}

export interface ChatToolCall {
  id: string
  name: string
  arguments: string
  result?: string
  status: ChatToolStatus
  error?: string
}

export interface ChatToolBlock {
  id: string
  kind: "tool"
  toolCall: ChatToolCall
}

export interface ChatThinkingBlock {
  id: string
  kind: "thinking"
  text: string
  done: boolean
}

export type ChatBlock =
  | ChatTextBlock
  | ChatUIBlock
  | ChatToolBlock
  | ChatThinkingBlock

export interface ChatSurfaceChange {
  anchor: string
  label: string
  kind: "updated" | "removed"
}

export interface ChatTurn {
  id: string
  role: ChatRole
  content: string
  wire?: string
  blocks: (ChatUIBlock | ChatThinkingBlock)[]
  status: ChatStatus
  error?: string
  earlierSurfaceChanges?: ChatSurfaceChange[]
}
