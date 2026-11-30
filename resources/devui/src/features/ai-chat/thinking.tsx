import { useEffect, useRef, useState } from "react"
import { Brain, ChevronDown, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ChatThinkingBlock } from "@/features/ai-chat/types"

export function ThinkingView({
  block,
  streaming,
}: {
  block: ChatThinkingBlock
  streaming: boolean
}) {
  const [expanded, setExpanded] = useState<boolean>()
  const bodyRef = useRef<HTMLDivElement>(null)
  const active = streaming && !block.done
  const open = expanded ?? active

  useEffect(() => {
    const el = bodyRef.current
    if (el && open) el.scrollTop = el.scrollHeight
  }, [block.text, open])

  return (
    <div className="chat-thinking-card">
      <button
        type="button"
        aria-expanded={open}
        className="text-muted-foreground flex w-full items-center gap-2 px-3 py-2 text-xs"
        onClick={() => setExpanded(!open)}
      >
        <Brain className="size-3.5 shrink-0" />
        <span>{block.done ? "已思考" : active ? "正在思考" : "思考已中断"}</span>
        {active && <Loader2 className="size-3 animate-spin" />}
        <span className="flex-1" />
        <ChevronDown
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div
          ref={bodyRef}
          className="chat-thinking-body text-muted-foreground max-h-24 overflow-y-auto border-t px-2.5 py-1.5 text-xs leading-normal whitespace-pre-wrap"
        >
          {block.text || "…"}
        </div>
      )}
    </div>
  )
}
