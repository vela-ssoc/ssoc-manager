import { useEffect, useRef, useState } from "react"
import { Brain, ChevronDown, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ChatThinkingBlock } from "@/features/ai-chat/types"

export function ThinkingView({ block }: { block: ChatThinkingBlock }) {
  const [open, setOpen] = useState(true)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (block.done) setOpen(false)
  }, [block.done])

  useEffect(() => {
    const el = bodyRef.current
    if (el && open) el.scrollTop = el.scrollHeight
  }, [block.text, open])

  return (
    <div className="bg-card max-w-3xl overflow-hidden rounded-md border">
      <button
        type="button"
        className="text-muted-foreground flex w-full items-center gap-2 px-3 py-2 text-xs"
        onClick={() => setOpen((prev) => !prev)}
      >
        <Brain className="size-3.5 shrink-0" />
        <span>{block.done ? "已思考" : "正在思考"}</span>
        {!block.done && <Loader2 className="size-3 animate-spin" />}
        <span className="flex-1" />
        <ChevronDown
          className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <div
          ref={bodyRef}
          className="text-muted-foreground max-h-60 overflow-y-auto border-t px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap"
        >
          {block.text || "…"}
        </div>
      )}
    </div>
  )
}