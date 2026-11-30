import type { AgentToRendererMessage } from "@a2ui/web_core/v1_0"

import type { ChatTurn, ChatUIBlock } from "./types"

const chartComponents = new Map([
  ["BarChart", "柱状图"], ["LineChart", "折线图"], ["PieChart", "饼图"],
  ["ResourceUsageCard", "容量占用"], ["DeviceStatusOverview", "设备连接概览"], ["Progress", "进度"], ["Stat", "指标"],
])

function surfaceComponents(op: AgentToRendererMessage) {
  if (!op || typeof op !== "object") return undefined
  if ("createSurface" in op) return op.createSurface?.components
  if ("updateComponents" in op) return op.updateComponents?.components
}

export function chartSurfaceID(messages: AgentToRendererMessage[]) {
  let surfaceID: string | undefined
  let hasChart = false
  for (const op of messages) {
    if (!op || typeof op !== "object") continue
    if ("createSurface" in op && op.createSurface) surfaceID = op.createSurface.surfaceId
    const components = surfaceComponents(op)
    if (Array.isArray(components) && components.some((component) => chartComponents.has(component?.component))) hasChart = true
  }
  return hasChart ? surfaceID : undefined
}

export function surfaceAnchor(turnID: string, activityID: string) {
  return `ai-chat-${turnID}-${activityID}`
}

function surfaceLabel(messages: AgentToRendererMessage[]) {
  let fallback: string | undefined
  for (let index = messages.length - 1; index >= 0; index--) {
    const components = surfaceComponents(messages[index])
    if (!Array.isArray(components)) continue
    for (const component of components) {
      if (!component || typeof component !== "object") continue
      if (component.component === "DeviceStatusOverview" && typeof component.scope === "string" && component.scope.trim()) {
        return `设备连接概览 · ${component.scope.trim()}`
      }
      if (typeof component.title === "string" && component.title.trim()) return component.title.trim()
      if (typeof component.text === "string" &&
        (component.component === "Heading" || component.id === "title" || component.id === "root")) {
        const label = component.text.trim().split("\n")[0].replace(/^#+\s+|^\*\*|\*\*$/g, "").trim()
        if (label) return label
      }
      fallback ??= chartComponents.get(component.component)
    }
  }
  return fallback ?? "内容"
}

export function applySurfaceEvent(
  turns: ChatTurn[],
  replyID: string,
  activityID: string,
  operations: AgentToRendererMessage[],
  mode: "snapshot" | "delta"
): ChatTurn[] {
  const last = operations.at(-1)
  if (!last || typeof last !== "object" || !turns.some((turn) => turn.id === replyID)) return turns

  const owner = turns.find((turn) => turn.blocks.some((block) => block.kind === "ui" && block.id === activityID))
  const previous = owner?.blocks.find((block): block is ChatUIBlock => block.kind === "ui" && block.id === activityID)
  const removed = "deleteSurface" in last
  if (!previous && (removed || mode === "delta")) return turns

  const keepRevision = mode === "delta" || (previous !== undefined && previous.messages.length <= operations.length &&
    previous.messages.every((op, index) => JSON.stringify(op) === JSON.stringify(operations[index])))
  if (previous && !removed && mode === "snapshot" && keepRevision && previous.messages.length === operations.length) {
    return turns
  }

  const targetID = owner?.id ?? replyID
  const messages = mode === "delta" && previous ? [...previous.messages, ...operations] : operations
  const block: ChatUIBlock = {
    kind: "ui",
    id: activityID,
    label: removed && previous ? previous.label : surfaceLabel(messages),
    revision: previous ? previous.revision + (keepRevision ? 0 : 1) : 0,
    messages,
  }

  return turns.map((turn) => {
    if (turn.id === targetID) {
      const blocks = previous
        ? turn.blocks.flatMap((item) => item === previous ? (removed ? [] : [block]) : [item])
        : [...turn.blocks, block]
      return { ...turn, blocks }
    }
    if (turn.id === replyID) {
      const anchor = surfaceAnchor(targetID, activityID)
      const earlierSurfaceChanges = (turn.earlierSurfaceChanges ?? []).filter((change) => change.anchor !== anchor)
      earlierSurfaceChanges.push({ anchor, label: block.label, kind: removed ? "removed" : "updated" })
      return { ...turn, earlierSurfaceChanges }
    }
    return turn
  })
}
