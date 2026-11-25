import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ComponentType,
} from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  A2uiSurface,
  MarkdownComponentContext,
  type MarkdownComponentProps,
  type ReactCatalogComponent,
} from "@a2ui/react"
import { MessageProcessor, type ActionPayload, type SurfaceModel } from "@a2ui/web_core"
import { injectBasicCatalogStyles } from "@a2ui/web_core/catalogs/basic/v1"
import type { AgentToRendererMessage } from "@a2ui/web_core/v1_0"

import { useIsDark } from "@/features/zip-file/file-icon"
import { chatBasicCatalog } from "@/features/ai-chat/catalog"
import { playgroundCatalog } from "@/features/ai-chat/playground-catalog"
import { cn } from "@/lib/utils"

if (typeof document !== "undefined") {
  injectBasicCatalogStyles()
}

function ChatMarkdown({ markdown }: MarkdownComponentProps) {
  return (
    <div className="markdown-body">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
    </div>
  )
}

function themeStyle(isDark: boolean): CSSProperties {
  return {
    colorScheme: isDark ? "dark" : "light",
    "--a2ui-color-background": "var(--card)",
    "--a2ui-color-on-background": "var(--foreground)",
    "--a2ui-color-surface": "var(--card)",
    "--a2ui-color-on-surface": "var(--card-foreground)",
    "--a2ui-color-primary": "var(--primary)",
    "--a2ui-color-primary-light": "var(--primary)",
    "--a2ui-color-primary-dark": "var(--primary)",
    "--a2ui-color-primary-hover":
      "color-mix(in srgb, var(--primary) 90%, transparent)",
    "--a2ui-color-on-primary": "var(--primary-foreground)",
    "--a2ui-color-secondary": "var(--muted)",
    "--a2ui-color-secondary-light": "var(--muted)",
    "--a2ui-color-secondary-dark": "var(--muted)",
    "--a2ui-color-secondary-hover": "var(--accent)",
    "--a2ui-color-on-secondary": "var(--foreground)",
    "--a2ui-color-border": "var(--border)",
    "--a2ui-color-input": "var(--background)",
    "--a2ui-color-on-input": "var(--foreground)",
    "--a2ui-border-radius": "0.75rem",
    "--a2ui-border-width": "1px",
    "--a2ui-border":
      "1px solid color-mix(in srgb, var(--border) 75%, transparent)",
    "--a2ui-font-family-title": "inherit",
    "--a2ui-font-family-monospace": "var(--font-family)",
    "--a2ui-font-size": "0.8125rem",
    "--a2ui-font-scale": "1.15",
    "--a2ui-line-height-body": "1.6",
    "--a2ui-line-height-headings": "1.3",
    "--a2ui-grid-base": "0.75rem",
    "--a2ui-text-color-text": "var(--foreground)",
    "--a2ui-text-caption-color": "var(--muted-foreground)",
    "--a2ui-text-a-color": "var(--primary)",
    "--a2ui-text-a-font-weight": "500",
    "--a2ui-label-font-size": "0.6875rem",
    "--a2ui-label-font-weight": "600",
    "--a2ui-card-background":
      "radial-gradient(140% 120% at 100% 0%, color-mix(in srgb, var(--primary) 7%, transparent) 0%, transparent 55%), linear-gradient(180deg, color-mix(in srgb, var(--primary) 4%, var(--card)) 0%, var(--card) 5rem)",
    "--a2ui-card-border":
      "1px solid color-mix(in srgb, var(--border) 75%, transparent)",
    "--a2ui-card-border-radius": "var(--radius)",
    "--a2ui-card-padding": "0.625rem",
    "--a2ui-card-margin": "0",
    "--a2ui-card-box-shadow":
      "0 1px 2px 0 rgb(0 0 0 / 0.04), 0 18px 40px -30px rgb(0 0 0 / 0.45)",
    "--a2ui-button-border-radius": "var(--radius)",
    "--a2ui-button-border":
      "1px solid color-mix(in srgb, var(--border) 80%, transparent)",
    "--a2ui-button-padding": "0.3125rem 0.5625rem",
    "--a2ui-button-margin": "0",
    "--a2ui-button-font-weight": "600",
    "--a2ui-textfield-border": "1px solid var(--input)",
    "--a2ui-textfield-border-radius": "var(--radius)",
    "--a2ui-textfield-padding": "0.375rem 0.5625rem",
    "--a2ui-textfield-color-border-focus": "var(--ring)",
    "--a2ui-textfield-color-error": "var(--destructive)",
    "--a2ui-checkbox-border": "1px solid var(--input)",
    "--a2ui-checkbox-border-radius": "var(--radius)",
    "--a2ui-checkbox-gap": "0.375rem",
    "--a2ui-checkbox-margin": "0",
    "--a2ui-checkbox-color-error": "var(--destructive)",
    "--a2ui-choicepicker-chip-border-radius": "999px",
    "--a2ui-choicepicker-chip-padding": "0.1875rem 0.5rem",
    "--a2ui-choicepicker-chip-background": "var(--muted)",
    "--a2ui-choicepicker-chip-background-selected": "var(--primary)",
    "--a2ui-choicepicker-chip-border":
      "1px solid color-mix(in srgb, var(--border) 80%, transparent)",
    "--a2ui-choicepicker-color-error": "var(--destructive)",
    "--a2ui-slider-margin": "0",
    "--a2ui-slider-track-color": "var(--muted)",
    "--a2ui-slider-thumb-color": "var(--primary)",
    "--a2ui-slider-color-error": "var(--destructive)",
    "--a2ui-divider-border":
      "1px solid color-mix(in srgb, var(--border) 65%, transparent)",
    "--a2ui-divider-spacing": "0.5rem",
    "--a2ui-list-padding": "0",
    "--a2ui-list-gap": "0.375rem",
    "--a2ui-row-gap": "0.5rem",
    "--a2ui-column-gap": "0.5rem",
    "--a2ui-tabs-border": "none",
    "--a2ui-tabs-header-background": "transparent",
    "--a2ui-tabs-header-background-active": "transparent",
    "--a2ui-tabs-header-color": "var(--muted-foreground)",
    "--a2ui-tabs-header-color-active": "var(--foreground)",
    "--a2ui-tabs-content-padding": "0.75rem 0 0",
    "--a2ui-modal-background": "var(--card)",
    "--a2ui-modal-border-radius": "var(--radius)",
    "--a2ui-modal-padding": "1rem",
    "--a2ui-modal-box-shadow":
      "0 24px 60px -20px rgb(0 0 0 / 0.45), 0 2px 8px rgb(0 0 0 / 0.08)",
    "--a2ui-modal-backdrop-bg": "rgb(0 0 0 / 0.45)",
    "--a2ui-image-border-radius": "0.75rem",
  } as CSSProperties
}

function isFunctionCall(record: Record<string, unknown>) {
  if (typeof record.call !== "string") return false
  return Object.keys(record).every(
    (key) => key === "call" || key === "args" || key === "catalogId"
  )
}

function normalizeBindings(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeBindings)
  }
  if (!value || typeof value !== "object") {
    return value
  }

  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length === 1 && keys[0] === "path" && typeof record.path === "string") {
    return { "@path": record.path }
  }
  if (isFunctionCall(record)) {
    const call: Record<string, unknown> = { "@call": record.call }
    if ("args" in record) call.args = normalizeBindings(record.args)
    if ("catalogId" in record) call.catalogId = record.catalogId
    return call
  }

  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) {
    next[key] = normalizeBindings(item)
  }
  return next
}

function normalizeChecks(component: unknown): unknown {
  if (!component || typeof component !== "object") {
    return component
  }

  const record = component as Record<string, unknown>
  const checks = record.checks
  if (!Array.isArray(checks)) {
    return component
  }

  const next: unknown[] = []
  for (const check of checks) {
    if (!check || typeof check !== "object") {
      next.push(check)
      continue
    }
    const rule = check as { condition?: Record<string, unknown> }
    const condition = rule.condition
    if (
      condition &&
      typeof condition === "object" &&
      condition["@call"] === "required" &&
      !condition.args
    ) {
      if (!("value" in record)) continue
      next.push({
        ...rule,
        condition: { ...condition, args: { value: record.value } },
      })
      continue
    }
    next.push(check)
  }
  return { ...record, checks: next }
}

type RawComponent = {
  id?: unknown
  child?: unknown
  children?: unknown
}

function collectRefs(component: RawComponent): string[] {
  const refs: string[] = []
  if (typeof component.child === "string") refs.push(component.child)
  const children = component.children
  if (Array.isArray(children)) {
    for (const item of children) {
      if (typeof item === "string") refs.push(item)
    }
  } else if (children && typeof children === "object") {
    const id = (children as { componentId?: unknown }).componentId
    if (typeof id === "string") refs.push(id)
  }
  return refs
}

function ensureRootId(components: unknown[]): unknown[] {
  const records = components.filter(
    (item): item is RawComponent & Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item)
  )
  if (records.some((item) => item.id === "root")) return components

  const referenced = new Set<string>()
  for (const item of records) {
    for (const ref of collectRefs(item)) referenced.add(ref)
  }
  const roots = records.filter(
    (item) =>
      item.component === "Card" &&
      typeof item.id === "string" &&
      item.id !== "" &&
      !referenced.has(item.id)
  )
  if (roots.length !== 1) return components

  const root = roots[0]
  return components.map((item) =>
    item === root ? { ...(item as Record<string, unknown>), id: "root" } : item
  )
}

function normalizeComponents(components: unknown[]): unknown[] {
  const parsed = normalizeBindings(components)
  if (!Array.isArray(parsed)) return components
  return ensureRootId(parsed.map(normalizeChecks))
}

function normalizeMessage(
  message: AgentToRendererMessage
): AgentToRendererMessage {
  const record = message as Record<string, unknown>
  const next: Record<string, unknown> = { ...record }
  if (record.version === "v1.0") {
    next.version = "1.0"
  }

  const create = record.createSurface as Record<string, unknown> | undefined
  if (create && Array.isArray(create.components)) {
    next.createSurface = {
      ...create,
      components: normalizeComponents(create.components),
    }
  }

  const update = record.updateComponents as Record<string, unknown> | undefined
  if (update && Array.isArray(update.components)) {
    next.updateComponents = {
      ...update,
      components: normalizeComponents(update.components),
    }
  }

  return next as unknown as AgentToRendererMessage
}

type FlatComponent = {
  component?: string
  id?: string
  child?: unknown
  children?: unknown
}

function surfaceComponents(messages: AgentToRendererMessage[]) {
  const out: FlatComponent[] = []
  for (const message of messages) {
    const record = message as Record<string, unknown>
    const create = record.createSurface as
      | { components?: FlatComponent[] }
      | undefined
    if (Array.isArray(create?.components)) out.push(...create.components)

    const update = record.updateComponents as
      | { components?: FlatComponent[] }
      | undefined
    if (Array.isArray(update?.components)) out.push(...update.components)
  }
  return out
}

function isAlertsMessage(messages: AgentToRendererMessage[]) {
  const names = new Set(
    surfaceComponents(messages).map((item) => item?.component)
  )
  return names.has("Icon") && names.has("List")
}

function isDetailMessage(messages: AgentToRendererMessage[]) {
  const components = surfaceComponents(messages)
  const card = components.find((item) => item?.component === "Card")
  const rootColumn = typeof card?.child === "string" ? card.child : ""
  const rowIds = new Set(
    components
      .filter((item) => item?.component === "Row")
      .map((item) => item?.id)
  )

  return components.some((item) => {
    if (item?.component !== "Column" || item.id === rootColumn) return false
    const children = item.children
    return (
      Array.isArray(children) &&
      children.some((id) => rowIds.has(id as string))
    )
  })
}

export function A2uiMessages({
  messages,
  onAction,
}: {
  messages: AgentToRendererMessage[]
  onAction?: (action: ActionPayload) => void
}) {
  const actionRef = useRef(onAction)
  const [processor] = useState(
    // eslint-disable-next-line react-hooks/refs
    () =>
      new MessageProcessor<ReactCatalogComponent>(
        [chatBasicCatalog, playgroundCatalog],
        (action) => actionRef.current?.(action)
      )
  )
  const [surfaces, setSurfaces] = useState<
    SurfaceModel<ReactCatalogComponent>[]
  >(() => Array.from(processor.getSurfaces().values()))
  const processed = useRef(0)
  const isDark = useIsDark()

  useEffect(() => {
    actionRef.current = onAction
  }, [onAction])

  useEffect(() => {
    const sync = () =>
      setSurfaces(Array.from(processor.getSurfaces().values()))
    const created = processor.onSurfaceCreated(sync)
    const deleted = processor.onSurfaceDeleted(sync)
    return () => {
      created.unsubscribe()
      deleted.unsubscribe()
    }
  }, [processor])

  useEffect(() => {
    if (processed.current >= messages.length) return
    const pending = messages
      .slice(processed.current)
      .map(normalizeMessage)
    processed.current = messages.length
    const errors = processor.processMessagesWithErrors(pending)
    if (errors.length) {
      console.warn("A2UI 消息处理失败", errors)
    }
    setSurfaces(Array.from(processor.getSurfaces().values()))
  }, [messages, processor])

  if (!surfaces.length) return null

  return (
    <MarkdownComponentContext.Provider
      value={ChatMarkdown as ComponentType<MarkdownComponentProps>}
    >
      <div
        className={cn(
          "a2ui-surface flex flex-col gap-2",
          isAlertsMessage(messages) && "a2ui-alerts",
          isDetailMessage(messages) && "a2ui-detail"
        )}
        style={themeStyle(isDark)}
      >
        {surfaces.map((surface) => (
          <A2uiSurface key={surface.id} surface={surface} />
        ))}
      </div>
    </MarkdownComponentContext.Provider>
  )
}




