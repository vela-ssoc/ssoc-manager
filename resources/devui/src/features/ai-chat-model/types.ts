export interface AIChatModelConfig {
  id?: string
  enabled: boolean
  base_url: string
  api_key: string
  max_step?: number
  models: AIChatModelEntry[]
  instruction: string
  created_at?: string
  updated_at?: string
}

export interface AIChatModelForm {
  enabled: boolean
  base_url: string
  api_key: string
  models: AIChatModelEntry[]
  instruction: string
}

export type AIChatModelProtocol = "responses" | "chat-completions" | "anthropic"

export interface AIModelModalities {
  input?: string[] | null
  output?: string[] | null
}

export interface AIModelLimit {
  context: number
  input?: number
  output: number
}

export interface AIChatModelEntry {
  name: string
  protocol: AIChatModelProtocol
  internal: boolean
  description: string
  family?: string
  tool_call: boolean
  modalities?: AIModelModalities | null
  limit?: AIModelLimit | null
  last_updated: string
  release_date: string
}

export interface AIModelInfo {
  model_name: string
  name: string
  organization: string
  description: string
  family?: string
  attachment: boolean
  reasoning: boolean
  tool_call: boolean
  modalities: AIModelModalities
  limit: AIModelLimit
  last_updated: string
  release_date: string
}

export interface UpstreamModel {
  id: string
  object?: string
  created?: number
  owned_by?: string
}

export interface UpstreamModelList {
  data?: UpstreamModel[]
}

export interface AIChatModelList {
  records: AIChatModelEntry[]
}

export interface AIModelInfoList {
  records: AIModelInfo[]
}

export interface UpstreamModelCandidate {
  name: string
  info?: AIModelInfo
}
