import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export function SectionPanel({
  icon: Icon,
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section
      className={cn(
        "bg-card flex min-w-0 flex-col overflow-hidden rounded-lg border",
        className
      )}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b px-3">
        <Icon className="text-muted-foreground size-3.5 shrink-0" />
        <h2 className="text-[12px] font-medium">{title}</h2>
        {description && (
          <span className="text-muted-foreground min-w-0 truncate text-[11px]">
            {description}
          </span>
        )}
        {actions && (
          <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div>
        )}
      </div>
      <div className={cn("min-w-0 flex-1", bodyClassName ?? "p-3")}>{children}</div>
    </section>
  )
}

export function FieldGrid({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3",
        className
      )}
    >
      {children}
    </div>
  )
}