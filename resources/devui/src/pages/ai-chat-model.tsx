import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  AudioLines,
  Brain,
  Bot,
  FileQuestion,
  FileText,
  Image as ImageIcon,
  Check,
  Eye,
  EyeOff,
  Layers,
  ListChecks,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Power,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  Server,
  Trash2,
  Wand2,
  Wrench,
  X,
  Type,
  Video,
  type LucideIcon,
} from "lucide-react"
import { z } from "zod"

import {
  ConfigEmptyState,
  ConfigFieldError,
  ConfigReadonlyRow,
  ConfigSection,
  ConfigStatusPill,
} from "@/components/config-panel"
import { InfoTooltip } from "@/components/info-tooltip"
import { TooltipHint } from "@/components/tooltip-hint"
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
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { aiChatModelApi } from "@/features/ai-chat-model/api"
import { aiChatSkillApi } from "@/features/ai-chat-skill/api"
import type {
  AIChatModelEntry,
  AIChatModelConfig,
  AIChatModelForm,
  AIChatModelProtocol,
  AIModelInfo,
  AIModelModalities,
  UpstreamModelCandidate,
} from "@/features/ai-chat-model/types"
import type { AIChatSkill } from "@/features/ai-chat-skill/types"

const schema = z.object({
  base_url: z
    .string()
    .trim()
    .min(1, "服务地址不能为空")
    .refine(
      (value) => /^https?:\/\/[^\s]+$/i.test(value),
      "请输入有效的 HTTP/HTTPS 地址"
    ),
  api_key: z.string().trim().min(1, "API Key 不能为空"),
  instruction: z.string().max(10000, "系统提示词不能超过 10000 字"),
})

function emptyForm(): AIChatModelForm {
  return {
    enabled: false,
    base_url: "",
    api_key: "",
    models: [],
    instruction: "",
  }
}

function toForm(config: AIChatModelConfig | null): AIChatModelForm {
  if (!config) return emptyForm()
  return {
    enabled: config.enabled ?? false,
    base_url: config.base_url ?? "",
    api_key: config.api_key ?? "",
    models: [...(config.models ?? [])],
    instruction: config.instruction ?? "",
  }
}

function collectErrors(error: z.ZodError) {
  const next: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "")
    if (!next[key]) next[key] = issue.message
  }
  return next
}

const SKILL_TEMPLATE = `---
name: 技能名称
description: 一句话说明该技能做什么
---

## 使用场景

描述何时使用该技能。

## 执行步骤

1. 第一步
2. 第二步
`

function validateSkillContent(content: string) {
  const text = content.trim()
  if (!text) return "SKILL 内容不能为空"
  if (!text.startsWith("---")) {
    return "SKILL 内容必须以 YAML front matter（---）开头"
  }
  const end = text.indexOf("\n---", 3)
  if (end < 0) return "front matter 缺少结束的 ---"
  const front = text.slice(3, end)
  if (!/^name:\s*\S+/m.test(front)) {
    return "front matter 必须包含 name"
  }
  if (!/^description:\s*\S+/m.test(front)) {
    return "front matter 必须包含 description"
  }
  if (!text.slice(end + 4).trim()) return "front matter 之后需要填写技能内容"
  return ""
}

type UpstreamSort = "upstream" | "name-asc" | "name-desc"
type ModelCapabilityFilter = "vision" | "reasoning" | "tools" | "attachments"

const MODEL_FILTER_OPTIONS: {
  value: ModelCapabilityFilter
  label: string
  icon: LucideIcon
}[] = [
  { value: "vision", label: "视觉", icon: Eye },
  { value: "reasoning", label: "推理", icon: Brain },
  { value: "tools", label: "工具调用", icon: Wrench },
  { value: "attachments", label: "附件", icon: Paperclip },
]

const UPSTREAM_SORT_OPTIONS: { value: UpstreamSort; label: string }[] = [
  { value: "name-asc", label: "名称升序" },
  { value: "name-desc", label: "名称降序" },
  { value: "upstream", label: "上游顺序" },
]

function compareModel(a: string, b: string) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
}

function modelLookupName(name: string) {
  return name.replace(/^(?:Private-|Self-)/, "")
}

function isInternalModel(name: string) {
  return /^(?:Private-|Self-)/.test(name)
}

function emptyModelEntry(name: string): AIChatModelEntry {
  return {
    name,
    protocol: "chat-completions",
    internal: isInternalModel(name),
    description: "",
    tool_call: false,
    modalities: null,
    limit: null,
    last_updated: "",
    release_date: "",
  }
}

function modelEntryWithInfo(name: string, info?: AIModelInfo): AIChatModelEntry {
  const entry = emptyModelEntry(name)
  if (!info) return entry
  return {
    ...entry,
    description: info.description,
    family: info.family ?? "",
    tool_call: info.tool_call,
    modalities: info.modalities ?? null,
    limit: info.limit ?? null,
    last_updated: info.last_updated ?? "",
    release_date: info.release_date ?? "",
  }
}

const MODEL_PROTOCOLS: { value: AIChatModelProtocol; label: string }[] = [
  { value: "chat-completions", label: "Chat Completions" },
  { value: "responses", label: "Responses" },
  { value: "anthropic", label: "Anthropic" },
]

const MODALITY_ICONS: Record<string, { label: string; icon: LucideIcon }> = {
  text: { label: "文本", icon: Type },
  image: { label: "图像", icon: ImageIcon },
  audio: { label: "音频", icon: AudioLines },
  video: { label: "视频", icon: Video },
  pdf: { label: "PDF", icon: FileText },
}

function ModelModalities({
  modalities,
}: {
  modalities?: AIModelModalities | null
}) {
  if (!modalities) return null

  const groups = [
    {
      label: "输入",
      Icon: ArrowDownToLine,
      values: modalities.input ?? [],
    },
    {
      label: "输出",
      Icon: ArrowUpFromLine,
      values: modalities.output ?? [],
    },
  ]

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {groups.map(({ label, Icon: DirectionIcon, values }) => (
        <div
          key={label}
          className="bg-muted/20 inline-flex items-center gap-1 rounded-md border px-1.5 py-1"
        >
          <span className="text-muted-foreground inline-flex items-center gap-1 text-[10px]">
            <DirectionIcon className="size-3" /> {label}
          </span>
          {values.map((value) => {
            const modality = MODALITY_ICONS[value.toLowerCase()]
            const Icon = modality?.icon ?? FileQuestion
            return (
              <TooltipHint
                key={`${label}-${value}`}
                content={`${label}：${modality?.label ?? value}`}
              >
                <span
                  tabIndex={0}
                  className="text-foreground/80 inline-flex size-5 items-center justify-center rounded"
                >
                  <Icon className="size-3.5" />
                </span>
              </TooltipHint>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function CapabilityMark({
  icon: Icon,
  label,
}: {
  icon: LucideIcon
  label: string
}) {
  return (
    <TooltipHint content={label}>
      <span
        tabIndex={0}
        className="bg-muted/50 text-muted-foreground inline-flex size-6 items-center justify-center rounded-md border"
      >
        <Icon className="size-3.5" />
      </span>
    </TooltipHint>
  )
}

function formatContextWindow(tokens: number) {
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 1 })}M`
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toLocaleString(undefined, { maximumFractionDigits: 1 })}K`
  }
  return tokens.toLocaleString()
}

function ContextWindow({
  tokens,
  compact = false,
}: {
  tokens: number
  compact?: boolean
}) {
  return (
    <TooltipHint content={`${tokens.toLocaleString()} tokens`}>
      <span
        className={cn(
          "bg-muted/20 inline-flex items-center gap-1.5 rounded-md border text-[10px]",
          compact ? "px-1.5 py-1" : "px-2 py-1"
        )}
      >
        <Layers className="text-muted-foreground size-3.5" />
        {!compact && <span className="text-muted-foreground">上下文窗口</span>}
        <span className="font-medium tabular-nums">
          {formatContextWindow(tokens)}{compact ? "" : " tokens"}
        </span>
      </span>
    </TooltipHint>
  )
}

export function AIChatModelPage() {
  const [config, setConfig] = useState<AIChatModelConfig | null>(null)
  const [form, setForm] = useState<AIChatModelForm>(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [showKey, setShowKey] = useState(false)
  const [modelInput, setModelInput] = useState("")
  const [upstreamQuery, setUpstreamQuery] = useState("")
  const [catalogFilters, setCatalogFilters] = useState<
    Set<ModelCapabilityFilter>
  >(() => new Set())
  const upstreamRequestId = useRef(0)
  const [upstream, setUpstream] = useState<UpstreamModelCandidate[]>([])
  const [upstreamSort, setUpstreamSort] = useState<UpstreamSort>("name-asc")
  const [fetchingModels, setFetchingModels] = useState(false)
  const [fetchingUpstreamInfo, setFetchingUpstreamInfo] = useState(false)
  const [loadingModelInfo, setLoadingModelInfo] = useState<Set<string>>(
    () => new Set()
  )
  const modelInfoQueue = useRef(new Map<string, Set<string>>())
  const modelInfoTimer = useRef<number | null>(null)
  const [skills, setSkills] = useState<AIChatSkill[]>([])
  const [skillsLoading, setSkillsLoading] = useState(true)
  const [skillOpen, setSkillOpen] = useState(false)
  const [skillEditing, setSkillEditing] = useState<AIChatSkill | null>(null)
  const [skillEnabled, setSkillEnabled] = useState(true)
  const [skillContent, setSkillContent] = useState("")
  const [skillError, setSkillError] = useState("")
  const [skillSaving, setSkillSaving] = useState(false)
  const [skillDelete, setSkillDelete] = useState<AIChatSkill | null>(null)
  const [skillDeleting, setSkillDeleting] = useState(false)
  const [tab, setTab] = useState<"model" | "skills">("model")

  const sortedUpstream = useMemo(() => {
    if (upstreamSort === "upstream") return upstream
    const list = [...upstream]
    list.sort(
      upstreamSort === "name-asc"
        ? (a, b) => compareModel(a.name, b.name)
        : (a, b) => compareModel(b.name, a.name)
    )
    return list
  }, [upstream, upstreamSort])

  const filteredUpstream = useMemo(() => {
    const query = upstreamQuery.trim().toLocaleLowerCase()
    return sortedUpstream.filter((candidate) => {
      const info = candidate.info
      if (
        query &&
        !`${candidate.name} ${info?.organization ?? ""}`
          .toLocaleLowerCase()
          .includes(query)
      ) {
        return false
      }
      if (catalogFilters.has("vision")) {
        const modalities = [
          ...(info?.modalities?.input ?? []),
          ...(info?.modalities?.output ?? []),
        ].map((value) => value.toLowerCase())
        if (!modalities.includes("image") && !modalities.includes("video")) {
          return false
        }
      }
      if (catalogFilters.has("reasoning") && !info?.reasoning) return false
      if (catalogFilters.has("tools") && !info?.tool_call) return false
      if (catalogFilters.has("attachments") && !info?.attachment) return false
      return true
    })
  }, [catalogFilters, sortedUpstream, upstreamQuery])

  const upstreamGroups = useMemo(() => {
    const groups = new Map<string, UpstreamModelCandidate[]>()
    for (const candidate of filteredUpstream) {
      const organization = candidate.info?.organization || "其他模型"
      const models = groups.get(organization) ?? []
      models.push(candidate)
      groups.set(organization, models)
    }
    return Array.from(groups, ([organization, models]) => ({
      organization,
      models,
    }))
  }, [filteredUpstream])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await aiChatModelApi.get()
      setConfig(data)
      setForm(toForm(data))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载聊天模型配置失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const loadSkills = useCallback(async () => {
    setSkillsLoading(true)
    try {
      const data = await aiChatSkillApi.list()
      setSkills(data.records ?? [])
    } catch (err) {
      setSkills([])
      toast.error(
        err instanceof Error ? err.message : "加载技能列表失败"
      )
    } finally {
      setSkillsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSkills()
  }, [loadSkills])

  const sortedSkills = useMemo(
    () =>
      [...skills].sort((a, b) => {
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
        return (a.front_matter?.name ?? "").localeCompare(
          b.front_matter?.name ?? "",
          "zh-CN"
        )
      }),
    [skills]
  )

  const update = (patch: Partial<AIChatModelForm>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })

  const startEdit = () => {
    setForm({ ...toForm(config), enabled: config ? config.enabled : true })
    setErrors({})
    setShowKey(false)
    setModelInput("")
    setUpstream([])
    setUpstreamQuery("")
    setCatalogFilters(new Set())
    setUpstreamSort("name-asc")
    setEditing(true)
  }

  const cancelEdit = () => {
    setForm(toForm(config))
    setErrors({})
    setShowKey(false)
    setModelInput("")
    setUpstream([])
    setUpstreamQuery("")
    setCatalogFilters(new Set())
    setUpstreamSort("name-asc")
    setEditing(false)
  }

  const addModel = (value: string, info?: AIModelInfo) => {
    const model = value.trim()
    if (!model || form.models.some((entry) => entry.name === model)) return
    const entry = modelEntryWithInfo(model, info)
    setForm((prev) =>
      prev.models.some((item) => item.name === model)
        ? prev
        : { ...prev, models: [...prev.models, entry] }
    )
    setModelInput("")
    clearError("models")

    const lookupName = modelLookupName(model).toLowerCase()
    if (!lookupName) return

    const queuedNames = modelInfoQueue.current.get(lookupName) ?? new Set()
    queuedNames.add(model)
    modelInfoQueue.current.set(lookupName, queuedNames)
    setLoadingModelInfo((prev) => new Set(prev).add(model))
    if (modelInfoTimer.current !== null) {
      window.clearTimeout(modelInfoTimer.current)
    }
    modelInfoTimer.current = window.setTimeout(() => {
      const batch = new Map(
        Array.from(modelInfoQueue.current, ([name, names]) => [
          name,
          Array.from(names),
        ])
      )
      modelInfoQueue.current.clear()
      modelInfoTimer.current = null
      if (!batch.size) return
      void aiChatModelApi
        .modelInfo(Array.from(batch.keys()))
        .then((data) => {
          for (const [lookupName, names] of batch) {
            const info = (data.records ?? []).find(
              (record) => record.model_name.toLowerCase() === lookupName
            )
            if (!info) continue
            setForm((prev) => ({
              ...prev,
              models: prev.models.map((item) =>
                names.includes(item.name)
                  ? {
                    ...modelEntryWithInfo(item.name, info),
                    protocol: item.protocol,
                    internal: item.internal,
                  }
                  : item
              ),
            }))
          }
        })
        .catch(() => {})
        .finally(() => {
          setLoadingModelInfo((prev) => {
            const next = new Set(prev)
            for (const names of batch.values()) {
              for (const name of names) next.delete(name)
            }
            return next
          })
        })
    }, 250)
  }

  const removeModel = (name: string) => {
    for (const [lookupName, names] of modelInfoQueue.current) {
      names.delete(name)
      if (!names.size) modelInfoQueue.current.delete(lookupName)
    }
    setLoadingModelInfo((prev) => {
      if (!prev.has(name)) return prev
      const next = new Set(prev)
      next.delete(name)
      return next
    })
    setForm((prev) => ({
      ...prev,
      models: prev.models.filter((model) => model.name !== name),
    }))
  }

  const updateModelProtocol = (
    name: string,
    protocol: AIChatModelProtocol
  ) => {
    setForm((prev) => ({
      ...prev,
      models: prev.models.map((model) =>
        model.name === name ? { ...model, protocol } : model
      ),
    }))
  }

  const fetchUpstream = useCallback(async (silent = false) => {
    const parsed = schema
      .pick({ base_url: true, api_key: true })
      .safeParse({ base_url: form.base_url, api_key: form.api_key })
    if (!parsed.success) {
      if (!silent) setErrors(collectErrors(parsed.error))
      return
    }

    const requestId = ++upstreamRequestId.current
    setFetchingModels(true)
    setFetchingUpstreamInfo(false)
    setUpstream([])
    setUpstreamQuery("")
    try {
      const data = await aiChatModelApi.listModels(
        parsed.data.base_url,
        parsed.data.api_key
      )
      if (upstreamRequestId.current !== requestId) return
      const ids = Array.from(
        new Set((data.data ?? []).map((item) => item.id).filter(Boolean))
      )
      setUpstream(ids.map((name) => ({ name })))
      setUpstreamQuery("")
      if (!ids.length && !silent) {
        toast.error("上游没有返回可用的模型")
        return
      }

      const lookupNames = Array.from(
        new Set(
          ids
            .map((name) => modelLookupName(name).toLowerCase())
            .filter(Boolean)
        )
      )
      if (!lookupNames.length) return

      setFetchingUpstreamInfo(true)
      const batches = Array.from(
        { length: Math.ceil(lookupNames.length / 1000) },
        (_, index) => lookupNames.slice(index * 1000, (index + 1) * 1000)
      )
      const records = (
        await Promise.all(
          batches.map((names) =>
            aiChatModelApi
              .modelInfo(names)
              .then((result) => result.records ?? [])
              .catch(() => [])
          )
        )
      ).flat()
      if (upstreamRequestId.current !== requestId) return

      const infoByName = new Map(
        records.map((record) => [record.model_name.toLowerCase(), record])
      )
      setUpstream(
        ids.map((name) => ({
          name,
          info: infoByName.get(modelLookupName(name).toLowerCase()),
        }))
      )
      setFetchingUpstreamInfo(false)
    } catch (err) {
      if (upstreamRequestId.current === requestId && !silent) {
        toast.error(
          err instanceof Error ? err.message : "获取上游模型列表失败"
        )
      }
    } finally {
      if (upstreamRequestId.current === requestId) {
        setFetchingModels(false)
        setFetchingUpstreamInfo(false)
      }
    }
  }, [form.api_key, form.base_url])

  useEffect(() => {
    if (!editing) return
    const parsed = schema
      .pick({ base_url: true, api_key: true })
      .safeParse({ base_url: form.base_url, api_key: form.api_key })
    if (!parsed.success) {
      setUpstream([])
      setFetchingModels(false)
      setFetchingUpstreamInfo(false)
      return
    }

    const timeout = window.setTimeout(() => {
      void fetchUpstream(true)
    }, 700)
    return () => {
      window.clearTimeout(timeout)
      upstreamRequestId.current += 1
      setFetchingModels(false)
      setFetchingUpstreamInfo(false)
    }
  }, [editing, fetchUpstream, form.api_key, form.base_url])

  const save = async () => {
    const models = Array.from(
      new Map(
        form.models
          .map((model) => ({ ...model, name: model.name.trim() }))
          .filter((model) => model.name)
          .map((model) => [model.name, model])
      ).values()
    )
    if (!models.length) {
      setErrors({ models: "至少添加一个模型" })
      return
    }
    if (models.length > 1000) {
      setErrors({ models: "模型数量不能超过 1000 个" })
      return
    }

    const parsed = schema.safeParse(form)
    if (!parsed.success) {
      setErrors(collectErrors(parsed.error))
      return
    }

    setSaving(true)
    try {
      await aiChatModelApi.update({
        enabled: form.enabled,
        base_url: parsed.data.base_url,
        api_key: parsed.data.api_key,
        models,
        instruction: form.instruction,
      })
      toast.success("聊天模型配置已保存")
      setShowKey(false)
      setUpstream([])
      setUpstreamQuery("")
      setEditing(false)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存聊天模型配置失败")
    } finally {
      setSaving(false)
    }
  }

  const openCreateSkill = () => {
    setSkillEditing(null)
    setSkillEnabled(true)
    setSkillContent(SKILL_TEMPLATE)
    setSkillError("")
    setSkillOpen(true)
  }

  const openEditSkill = (skill: AIChatSkill) => {
    setSkillEditing(skill)
    setSkillEnabled(skill.enabled)
    setSkillContent(skill.content ?? "")
    setSkillError("")
    setSkillOpen(true)
  }

  const saveSkill = async () => {
    const error = validateSkillContent(skillContent)
    if (error) {
      setSkillError(error)
      return
    }

    setSkillSaving(true)
    try {
      const payload = { enabled: skillEnabled, content: skillContent }
      if (skillEditing) {
        await aiChatSkillApi.update(skillEditing.id, payload)
      } else {
        await aiChatSkillApi.create(payload)
      }
      toast.success(skillEditing ? "技能已更新" : "技能已创建")
      setSkillOpen(false)
      await loadSkills()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "保存技能失败"
      )
    } finally {
      setSkillSaving(false)
    }
  }

  const deleteSkill = async () => {
    if (!skillDelete) return
    setSkillDeleting(true)
    try {
      await aiChatSkillApi.remove(skillDelete.id)
      toast.success("技能已删除")
      setSkillDelete(null)
      await loadSkills()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "删除技能失败"
      )
    } finally {
      setSkillDeleting(false)
    }
  }

  if (loading && !config) {
    return (
      <div className="h-full overflow-y-auto p-4">
        <div className="mx-auto flex w-full max-w-4xl animate-pulse flex-col gap-4">
          <div className="flex items-center gap-3 rounded-md border bg-card px-4 py-3">
            <div className="bg-muted size-10 shrink-0 rounded-md" />
            <div className="grid gap-2">
              <div className="bg-muted h-3.5 w-28 rounded" />
              <div className="bg-muted h-2.5 w-48 rounded" />
            </div>
          </div>
          <div className="h-44 rounded-md border bg-card" />
          <div className="h-32 rounded-md border bg-card" />
        </div>
      </div>
    )
  }

  const enabled = editing ? form.enabled : Boolean(config?.enabled)
  const status = !config && !editing ? "empty" : enabled ? "enabled" : "disabled"
  const key = config?.api_key ?? ""

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <div
          className={cn(
            "relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-md border bg-card px-4 py-3 transition-colors",
            status === "enabled" && "border-primary/30"
          )}
        >
          <span
            className={cn(
              "absolute inset-y-0 left-0 w-0.5 transition-colors",
              status === "enabled"
                ? "bg-primary"
                : status === "empty"
                  ? "bg-amber-500/60"
                  : "bg-border"
            )}
          />
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-md transition-colors",
                status === "enabled"
                  ? "bg-primary/10 text-primary"
                  : status === "empty"
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "bg-muted text-muted-foreground"
              )}
            >
              <Bot className="size-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-semibold">聊天模型</h1>
                <ConfigStatusPill state={status} />
              </div>
              <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-xs">
                <span>AI 助手使用的对话模型与默认提示词</span>
                <InfoTooltip label="聊天模型配置说明">
                  <p>兼容 OpenAI 的 chat completions 接口，服务地址填写到版本前缀，例如 /v1。</p>
                  <p>模型列表决定 AI 助手可使用的模型，至少需要配置一个。</p>
                  <p>系统提示词会作为默认 Prompt 下发给模型，留空时使用系统内置提示词。</p>
                  <p>关闭后聊天模型配置保留，但 AI 助手不可使用。</p>
                </InfoTooltip>
              </div>
            </div>
          </div>

          {tab === "model" && (
            <div className="flex shrink-0 items-center gap-2">
              {editing ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={cancelEdit}
                  >
                    <X /> 取消
                  </Button>
                  <Button
                    size="sm"
                    disabled={saving || loadingModelInfo.size > 0}
                    onClick={() => void save()}
                  >
                    <Save />
                    {saving
                      ? "保存中…"
                      : loadingModelInfo.size > 0
                        ? "获取模型信息中…"
                        : "保存"}
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" onClick={startEdit}>
                  <Pencil /> 编辑
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b" role="tablist" aria-label="聊天模型配置">
          <button
            id="ai-chat-model-tab"
            type="button"
            role="tab"
            aria-selected={tab === "model"}
            aria-controls="ai-chat-model-panel"
            className={cn(
              "border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              tab === "model"
                ? "border-primary text-foreground font-medium"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
            onClick={() => setTab("model")}
          >
            模型
          </button>
          <button
            id="ai-chat-skill-tab"
            type="button"
            role="tab"
            disabled={editing}
            aria-selected={tab === "skills"}
            aria-controls="ai-chat-skill-panel"
            className={cn(
              "border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              tab === "skills"
                ? "border-primary text-foreground font-medium"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
            onClick={() => setTab("skills")}
          >
            SKILL
          </button>
        </div>

        <div
          id={tab === "model" ? "ai-chat-model-panel" : "ai-chat-skill-panel"}
          role="tabpanel"
          aria-labelledby={tab === "model" ? "ai-chat-model-tab" : "ai-chat-skill-tab"}
          className="min-w-0"
        >
          {tab === "model" && (!editing && !config ? (
            <ConfigEmptyState
              icon={Bot}
              title="尚未配置聊天模型"
              description="配置 OpenAI 兼容接口后，AI 助手才能使用模型进行对话。"
              action={
                <Button size="sm" onClick={startEdit}>
                  <Pencil /> 立即配置
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              <ConfigSection
                icon={Server}
                title="连接配置"
                description="OpenAI 兼容接口地址与访问凭证"
              >
                {editing ? (
                  <div className="grid gap-4 p-4 sm:grid-cols-2">
                    <div className="grid gap-1.5 sm:col-span-2">
                      <Label htmlFor="ai-base-url">服务地址</Label>
                      <Input
                        id="ai-base-url"
                        value={form.base_url}
                        placeholder="https://api.openai.com/v1"
                        onChange={(event) => {
                          update({ base_url: event.target.value })
                          clearError("base_url")
                        }}
                      />
                      <p className="text-muted-foreground text-[11px]">
                      填写到版本前缀，不包含 /chat/completions
                      </p>
                      <ConfigFieldError message={errors.base_url} />
                    </div>

                    <div className="grid gap-1.5 sm:col-span-2">
                      <Label htmlFor="ai-api-key">API Key</Label>
                      <div className="relative">
                        <Input
                          id="ai-api-key"
                          type={showKey ? "text" : "password"}
                          value={form.api_key}
                          placeholder="sk-…"
                          autoComplete="new-password"
                          className="pr-9"
                          onChange={(event) => {
                            update({ api_key: event.target.value })
                            clearError("api_key")
                          }}
                        />
                        <button
                          type="button"
                          aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded"
                          onClick={() => setShowKey((visible) => !visible)}
                        >
                          {showKey ? (
                            <EyeOff className="size-3.5" />
                          ) : (
                            <Eye className="size-3.5" />
                          )}
                        </button>
                      </div>
                      <ConfigFieldError message={errors.api_key} />
                    </div>

                    <div
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-md border px-3.5 py-3 transition-colors sm:col-span-2",
                        form.enabled
                          ? "border-primary/25 bg-primary/5"
                          : "bg-muted/20"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-md transition-colors",
                            form.enabled
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground"
                          )}
                        >
                          <Power className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium">启用聊天模型</div>
                          <p className="text-muted-foreground mt-0.5 text-xs">
                          关闭后保留配置，但 AI 助手不可使用
                          </p>
                        </div>
                      </div>
                      <Switch
                        checked={form.enabled}
                        label="启用聊天模型"
                        onCheckedChange={(value) => update({ enabled: value })}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="divide-y px-4">
                    <ConfigReadonlyRow
                      label="服务地址"
                      value={config?.base_url}
                      mono
                    />
                    <ConfigReadonlyRow
                      label="API Key"
                      value={key ? (showKey ? key : "••••••••") : undefined}
                      mono
                      action={
                        key ? (
                          <TooltipHint
                            content={showKey ? "隐藏 API Key" : "显示 API Key"}
                          >
                            <button
                              type="button"
                              aria-label={showKey ? "隐藏 API Key" : "显示 API Key"}
                              className="text-muted-foreground hover:text-foreground flex size-5 shrink-0 items-center justify-center rounded"
                              onClick={() => setShowKey((visible) => !visible)}
                            >
                              {showKey ? (
                                <EyeOff className="size-3.5" />
                              ) : (
                                <Eye className="size-3.5" />
                              )}
                            </button>
                          </TooltipHint>
                        ) : undefined
                      }
                    />
                  </div>
                )}
              </ConfigSection>

              <ConfigSection
                icon={ListChecks}
                title="可用模型"
                description={
                  editing
                    ? "服务地址和 API Key 填写完成后自动获取上游模型，点击即可添加"
                    : "AI 助手可使用的模型"
                }
                actions={
                  editing ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={fetchingModels}
                      onClick={() => void fetchUpstream()}
                    >
                      <RefreshCw
                        className={cn(fetchingModels && "animate-spin")}
                      />
                      {fetchingModels
                        ? fetchingUpstreamInfo
                          ? "查询模型资料…"
                          : "获取上游列表…"
                        : "刷新上游列表"}
                    </Button>
                  ) : undefined
                }
              >
                {editing ? (
                  <div className="grid gap-3 p-4">
                    {upstream.length > 0 ? (
                      <div className="grid gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-muted-foreground text-xs">
                          上游目录
                            <span className="text-foreground ml-1.5 font-medium tabular-nums">
                              {filteredUpstream.length}
                            </span>
                            <span className="ml-1">/ {upstream.length}</span>
                          </span>
                          <Select
                            value={upstreamSort}
                            onValueChange={(value) =>
                              setUpstreamSort(value as UpstreamSort)
                            }
                          >
                            <SelectTrigger
                              size="sm"
                              className="text-muted-foreground hover:bg-accent/60 data-[size=sm]:h-7 h-7 gap-1 border-0 bg-transparent px-2 text-[11px] shadow-none focus-visible:ring-1 [&_svg]:size-3"
                              aria-label="上游模型排序方式"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent align="end" className="min-w-28">
                              {UPSTREAM_SORT_OPTIONS.map((option) => (
                                <SelectItem
                                  key={option.value}
                                  value={option.value}
                                  className="text-xs"
                                >
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="relative">
                          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" />
                          <Input
                            value={upstreamQuery}
                            placeholder="搜索模型名称或厂商"
                            className="h-8 pl-9 text-xs"
                            onChange={(event) =>
                              setUpstreamQuery(event.target.value)
                            }
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-muted-foreground mr-1 text-[10px]">
                          能力筛选
                          </span>
                          {MODEL_FILTER_OPTIONS.map((filter) => {
                            const active = catalogFilters.has(filter.value)
                            const Icon = filter.icon
                            return (
                              <button
                                key={filter.value}
                                type="button"
                                aria-pressed={active}
                                className={cn(
                                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[10px] transition-colors",
                                  active
                                    ? "border-primary/40 bg-primary/10 text-primary"
                                    : "text-muted-foreground hover:bg-accent/60"
                                )}
                                onClick={() =>
                                  setCatalogFilters((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(filter.value)) {
                                      next.delete(filter.value)
                                    } else {
                                      next.add(filter.value)
                                    }
                                    return next
                                  })
                                }
                              >
                                <Icon className="size-3" />
                                {filter.label}
                              </button>
                            )
                          })}
                        </div>
                        <div className="max-h-80 overflow-y-auto rounded-md border bg-card">
                          {upstreamGroups.length > 0 ? (
                            upstreamGroups.map((group) => (
                              <div key={group.organization}>
                                <div className="bg-muted/50 text-muted-foreground sticky top-0 z-10 flex items-center justify-between border-b px-3 py-1.5 text-[10px] font-medium">
                                  <span>{group.organization}</span>
                                  <span className="tabular-nums">
                                    {group.models.length}
                                  </span>
                                </div>
                                <div className="divide-y">
                                  {group.models.map((candidate) => {
                                    const added = form.models.some(
                                      (entry) => entry.name === candidate.name
                                    )
                                    const Icon = added ? Check : Plus
                                    return (
                                      <button
                                        key={candidate.name}
                                        type="button"
                                        disabled={added}
                                        className={cn(
                                          "group flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-left transition-colors",
                                          added
                                            ? "bg-primary/5"
                                            : "hover:bg-accent/50"
                                        )}
                                        onClick={() => {
                                          const entry = modelEntryWithInfo(
                                            candidate.name,
                                            candidate.info
                                          )
                                          setForm((prev) =>
                                            prev.models.some(
                                              (model) =>
                                                model.name === candidate.name
                                            )
                                              ? prev
                                              : {
                                                ...prev,
                                                models: [...prev.models, entry],
                                              }
                                          )
                                          clearError("models")
                                        }}
                                      >
                                        <span className="bg-muted/60 text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full">
                                          <Bot className="size-3.5" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                                            <span className="truncate font-mono text-xs font-medium">
                                              {candidate.name}
                                            </span>
                                            {isInternalModel(candidate.name) && (
                                              <span className="text-muted-foreground rounded-full border px-2 py-0.5 text-[9px]">
                                              内部模型
                                              </span>
                                            )}
                                            {candidate.info?.family && (
                                              <span className="text-muted-foreground text-[10px]">
                                                {candidate.info.family}
                                              </span>
                                            )}
                                          </span>
                                        </span>
                                        <span className="flex shrink-0 items-center gap-1.5">
                                          {candidate.info?.limit && (
                                            <ContextWindow
                                              tokens={candidate.info.limit.context}
                                              compact
                                            />
                                          )}
                                          {candidate.info?.modalities && (
                                            <ModelModalities
                                              modalities={candidate.info.modalities}
                                            />
                                          )}
                                          {candidate.info?.reasoning && (
                                            <CapabilityMark
                                              icon={Brain}
                                              label="支持推理"
                                            />
                                          )}
                                          {candidate.info?.tool_call && (
                                            <CapabilityMark
                                              icon={Wrench}
                                              label="支持工具调用"
                                            />
                                          )}
                                          {candidate.info?.attachment && (
                                            <CapabilityMark
                                              icon={Paperclip}
                                              label="支持附件"
                                            />
                                          )}
                                          <Icon
                                            className={cn(
                                              "size-4",
                                              added
                                                ? "text-primary"
                                                : "text-muted-foreground group-hover:text-foreground"
                                            )}
                                          />
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="text-muted-foreground px-4 py-8 text-center text-xs">
                            没有符合条件的模型
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="text-muted-foreground flex min-h-20 items-center justify-center rounded-md border border-dashed px-4 py-3 text-center text-xs">
                        {fetchingModels
                          ? "正在获取上游模型列表…"
                          : form.base_url && form.api_key
                            ? "暂未获取到模型列表，可刷新列表或手动添加模型。"
                            : "填写有效的服务地址和 API Key 后，将自动获取上游模型列表。"}
                      </div>
                    )}

                    <div className="grid gap-2">
                      <div className="text-xs font-medium">
                      已选择模型（{form.models.length}）
                      </div>
                      <div className="grid max-h-80 gap-2 overflow-y-auto">
                        {form.models.map((model) => (
                          <div
                            key={model.name}
                            className="grid gap-3 rounded-md border bg-card p-3"
                          >
                            <div className="flex min-w-0 items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
                                  <Bot className="size-4" />
                                </span>
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate font-mono text-xs font-medium">
                                      {model.name}
                                    </span>
                                    {model.internal && (
                                      <span className="text-muted-foreground rounded border px-1.5 py-0.5 text-[9px]">
                                      内部模型
                                      </span>
                                    )}
                                  </div>
                                  {model.family && (
                                    <span className="text-muted-foreground mt-0.5 block truncate text-[10px]">
                                      {model.family}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Select
                                  value={model.protocol}
                                  onValueChange={(value) =>
                                    updateModelProtocol(
                                      model.name,
                                    value as AIChatModelProtocol
                                    )
                                  }
                                >
                                  <SelectTrigger
                                    size="sm"
                                    className="h-7 w-36 text-[11px]"
                                    aria-label={`${model.name} 协议`}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent align="end">
                                    {MODEL_PROTOCOLS.map((protocol) => (
                                      <SelectItem
                                        key={protocol.value}
                                        value={protocol.value}
                                        className="text-xs"
                                      >
                                        {protocol.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <button
                                  type="button"
                                  aria-label={`移除模型 ${model.name}`}
                                  className="text-muted-foreground hover:text-destructive flex size-7 items-center justify-center rounded"
                                  onClick={() => removeModel(model.name)}
                                >
                                  <X className="size-3.5" />
                                </button>
                              </div>
                            </div>
                            {(model.modalities ||
                            model.limit ||
                            model.tool_call ||
                            model.release_date ||
                            model.last_updated) && (
                              <div className="grid gap-2 border-t pt-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {model.limit && (
                                    <ContextWindow tokens={model.limit.context} />
                                  )}
                                  {model.modalities && (
                                    <ModelModalities
                                      modalities={model.modalities}
                                    />
                                  )}
                                </div>
                                <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
                                  {model.tool_call && <span>支持工具调用</span>}
                                  {model.release_date && (
                                    <span>发布 {model.release_date}</span>
                                  )}
                                  {model.last_updated && (
                                    <span>更新 {model.last_updated}</span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                        {form.models.length === 0 && (
                          <span className="text-muted-foreground text-xs">
                          尚未选择模型
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={modelInput}
                        placeholder="手动添加模型 ID（可选）"
                        onChange={(event) => setModelInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                          !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault()
                            addModel(modelInput)
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => addModel(modelInput)}
                      >
                        <Plus /> 添加
                      </Button>
                    </div>
                    <p className="text-muted-foreground text-[11px]">
                    Private- / Self- 前缀会按原样保存并提交。
                    </p>
                    <ConfigFieldError message={errors.models} />
                  </div>
                ) : (
                  <div className="p-4">
                    {config?.models?.length ? (
                      <div className="grid max-h-60 gap-2 overflow-y-auto">
                        {config.models.map((model) => (
                          <div
                            key={model.name}
                            className="grid gap-2 rounded-md border bg-card px-3 py-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-medium">
                                {model.name}
                              </span>
                              {model.internal && (
                                <span className="text-muted-foreground rounded border px-1.5 py-0.5 text-[9px]">
                                内部模型
                                </span>
                              )}
                              {model.family && (
                                <span className="text-muted-foreground rounded border px-1.5 py-0.5 text-[9px]">
                                  {model.family}
                                </span>
                              )}
                              <span className="text-muted-foreground rounded border px-1.5 py-0.5 text-[9px]">
                                {MODEL_PROTOCOLS.find(
                                  (protocol) => protocol.value === model.protocol
                                )?.label ?? model.protocol}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {model.limit && (
                                <ContextWindow tokens={model.limit.context} />
                              )}
                              <ModelModalities modalities={model.modalities} />
                            </div>
                            {model.tool_call && (
                              <span className="text-muted-foreground text-[10px]">
                              支持工具调用
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-6 text-center">
                        <ListChecks className="text-muted-foreground size-5 opacity-60" />
                        <span className="text-muted-foreground text-xs">
                        暂无可用模型
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </ConfigSection>

              <ConfigSection
                icon={MessageSquareText}
                title="系统提示词"
                description="可选，作为默认 Prompt 下发给模型"
              >
                {editing ? (
                  <div className="grid gap-1.5 p-4">
                    <Textarea
                      value={form.instruction}
                      maxLength={10000}
                      rows={6}
                      placeholder="留空则使用系统内置提示词"
                      className="resize-y"
                      onChange={(event) => {
                        update({ instruction: event.target.value })
                        clearError("instruction")
                      }}
                    />
                    <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                      <span>留空则使用系统内置提示词</span>
                      <span className="tabular-nums">
                        {form.instruction.length}/10000
                      </span>
                    </div>
                    <ConfigFieldError message={errors.instruction} />
                  </div>
                ) : config?.instruction ? (
                  <div className="markdown-body max-h-96 overflow-y-auto p-4">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {config.instruction}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <div className="p-4">
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-6 text-center">
                      <MessageSquareText className="text-muted-foreground size-5 opacity-60" />
                      <span className="text-muted-foreground text-xs">
                      未配置，使用系统内置提示词
                      </span>
                    </div>
                  </div>
                )}
              </ConfigSection>

              <div className="text-muted-foreground flex flex-wrap items-center gap-x-6 gap-y-1 px-1 text-[11px]">
                <span>
                  创建时间{" "}
                  {config?.created_at ? formatDateTime(config.created_at) : "—"}
                </span>
                <span>
                  更新时间{" "}
                  {config?.updated_at ? formatDateTime(config.updated_at) : "—"}
                </span>
              </div>
            </div>
          ))}

          {tab === "skills" && (
            <div className="flex flex-col gap-4">
              <ConfigSection
                icon={Wand2}
                title="技能（SKILL）"
                description="为 AI 助手挂载可复用的 SKILL.md 指令"
                actions={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={openCreateSkill}
                  >
                    <Plus /> 新增技能
                  </Button>
                }
              >
                {skillsLoading ? (
                  <div className="text-muted-foreground flex items-center justify-center gap-2 p-6 text-xs">
                    <Loader2 className="size-3.5 animate-spin" />
                    加载中…
                  </div>
                ) : sortedSkills.length === 0 ? (
                  <div className="p-4">
                    <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-6 text-center">
                      <Wand2 className="text-muted-foreground size-5 opacity-60" />
                      <span className="text-muted-foreground text-xs">
                        暂无技能
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y">
                    {sortedSkills.map((skill) => (
                      <div
                        key={skill.id}
                        className="flex items-start gap-3 px-4 py-3"
                      >
                        <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-md">
                          <Wand2 className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">
                              {skill.front_matter?.name || "未命名技能"}
                            </span>
                            <ConfigStatusPill
                              state={skill.enabled ? "enabled" : "disabled"}
                            />
                          </div>
                          <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">
                            {skill.front_matter?.description || "无描述"}
                          </p>
                          {skill.updated_at && (
                            <div className="text-muted-foreground mt-1 text-[11px]">
                              更新于 {formatDateTime(skill.updated_at)}
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label="编辑技能"
                            onClick={() => openEditSkill(skill)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive size-7"
                            aria-label="删除技能"
                            onClick={() => setSkillDelete(skill)}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ConfigSection>
            </div>
          )}

          {tab === "model" && loading && config && (
            <div className="text-muted-foreground flex items-center justify-center gap-2 text-xs">
              <Loader2 className="size-3.5 animate-spin" />
              刷新中…
            </div>
          )}
        </div>
      </div>

      <Dialog open={skillOpen} onOpenChange={setSkillOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{skillEditing ? "编辑技能" : "新增技能"}</DialogTitle>
            <DialogDescription>
              SKILL 使用 Markdown + YAML front matter，名称与描述会作为技能索引提供给 AI。
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-medium">启用技能</div>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  停用后不会挂载到 AI 助手
                </p>
              </div>
              <Switch
                checked={skillEnabled}
                label="启用技能"
                onCheckedChange={setSkillEnabled}
              />
            </div>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="ai-skill-content">SKILL 内容</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground h-6 text-[11px]"
                  onClick={() => {
                    setSkillContent(SKILL_TEMPLATE)
                    setSkillError("")
                  }}
                >
                  <Wand2 /> 插入模板
                </Button>
              </div>
              <Textarea
                id="ai-skill-content"
                value={skillContent}
                rows={16}
                maxLength={100000}
                spellCheck={false}
                placeholder="---\nname: 技能名称\ndescription: 一句话说明\n---\n\n## 使用场景\n..."
                className="resize-y font-mono text-xs leading-relaxed"
                onChange={(event) => {
                  setSkillContent(event.target.value)
                  setSkillError("")
                }}
              />
              <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
                <span>必须以 --- 开头，并包含 name 与 description</span>
                <span className="tabular-nums">
                  {skillContent.length}/100000
                </span>
              </div>
              <ConfigFieldError message={skillError} />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={skillSaving}
              onClick={() => setSkillOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={skillSaving}
              onClick={() => void saveSkill()}
            >
              {skillSaving ? "保存中…" : "保存"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(skillDelete)}
        onOpenChange={(open) => {
          if (!open) setSkillDelete(null)
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>删除技能</DialogTitle>
            <DialogDescription>
              将删除技能「{skillDelete?.front_matter?.name || "未命名技能"}
              」，删除后不可恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={skillDeleting}
              onClick={() => setSkillDelete(null)}
            >
              取消
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={skillDeleting}
              onClick={() => void deleteSkill()}
            >
              {skillDeleting ? "删除中…" : "删除"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

