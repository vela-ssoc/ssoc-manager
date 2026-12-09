import { TooltipHint } from "@/components/tooltip-hint"
import { cn } from "@/lib/utils"

export function DetailField({
  label,
  value,
  mono = false,
}: {
  label: string
  value?: string
  mono?: boolean
}) {
  const text = value && value.trim() ? value : "—"
  return (
    <div className="grid min-w-0 content-start gap-1">
      <div className="text-muted-foreground text-[10px] leading-none">{label}</div>
      <TooltipHint content={text}>
        <div className={cn("text-foreground truncate text-xs", mono && "font-mono")}>
          {text}
        </div>
      </TooltipHint>
    </div>
  )
}