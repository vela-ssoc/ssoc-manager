import {
  createComponentImplementation,
  type ReactCatalogComponent,
} from "@a2ui/react"
import type { CSSProperties } from "react"
import { useId, useRef, useState } from "react"
import { Catalog } from "@a2ui/web_core"
import {
  basicCatalog,
  ChoicePickerApi,
  DateTimeInputApi,
  IconApi,
  SliderApi,
} from "@a2ui/web_core/catalogs/basic/v1"
import {
  CalendarDays,
  Check,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Info,
  Lock,
  Pause,
  Play,
  Trash2,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

const ICON_MAP: Record<string, { icon: LucideIcon; className: string }> = {
  check: {
    icon: CircleCheck,
    className: "text-green-600 dark:text-green-400",
  },
  close: { icon: X, className: "text-muted-foreground" },
  delete: { icon: Trash2, className: "text-red-600 dark:text-red-400" },
  error: { icon: CircleX, className: "text-red-600 dark:text-red-400" },
  info: { icon: Info, className: "text-muted-foreground" },
  lock: { icon: Lock, className: "text-muted-foreground" },
  pause: { icon: Pause, className: "text-muted-foreground" },
  play: { icon: Play, className: "text-muted-foreground" },
  warning: {
    icon: TriangleAlert,
    className: "text-amber-600 dark:text-amber-400",
  },
}

const IconComponent = createComponentImplementation(IconApi, ({ props }) => {
  const name = typeof props.name === "string" ? props.name : ""
  const entry = ICON_MAP[name] ?? {
    icon: CircleHelp,
    className: "text-muted-foreground",
  }
  const Icon = entry.icon
  return <Icon className={cn("size-4 shrink-0", entry.className)} />
})

const SliderComponent = createComponentImplementation(
  SliderApi,
  ({ props }) => {
    const min = Number(props.min ?? 0)
    const max = Number(props.max ?? 100)
    const steps = Number(
      (props as typeof props & { steps?: number }).steps ?? 0
    )
    const step = steps > 0 && max > min ? (max - min) / steps : 1
    const raw = Number(props.value ?? min)
    const value = Math.min(max, Math.max(min, Number.isFinite(raw) ? raw : min))
    const progress = max > min ? ((value - min) / (max - min)) * 100 : 0
    const setValue = (
      props as typeof props & { setValue?: (value: number) => void }
    ).setValue
    const text = new Intl.NumberFormat("zh-CN", {
      maximumFractionDigits: 2,
    }).format(value)

    return (
      <div className="a2ui-slider">
        <div className="a2ui-slider-head">
          <span className="a2ui-slider-label">{props.label ?? ""}</span>
          <span className="a2ui-slider-value">{text}</span>
        </div>
        <input
          type="range"
          className="a2ui-slider-input"
          aria-label={props.label ?? "滑块"}
          min={min}
          max={max}
          step={step}
          value={value}
          style={
            {
              "--a2ui-slider-progress": `${progress}%`,
            } as CSSProperties
          }
          onChange={(event) => setValue?.(Number(event.target.value))}
        />
      </div>
    )
  }
)

function localISODate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function normalizeDateTime(value: string, type: "date" | "time") {
  if (!value) return ""
  if (value.includes("T")) {
    const [datePart, timePart] = value.split("T")
    if (type === "date") return datePart?.slice(0, 10) ?? ""
    return timePart?.slice(0, 5) ?? ""
  }
  if (type === "date") return value.includes("-") ? value.slice(0, 10) : ""
  return value.includes(":") ? value.slice(0, 5) : ""
}

const DateTimeInputComponent = createComponentImplementation(
  DateTimeInputApi,
  ({ props }) => {
    const extended = props as typeof props & {
      enableTime?: boolean
      enableDate?: boolean
      setValue?: (value: string) => void
    }
    const enableTime = Boolean(extended.enableTime)
    const enableDate = extended.enableDate ?? !enableTime
    const rawValue =
      typeof props.value === "string"
        ? props.value
        : props.value
          ? String(props.value)
          : ""
    const rawMin = typeof props.min === "string" ? props.min : ""
    const rawMax = typeof props.max === "string" ? props.max : ""
    const dateValue = normalizeDateTime(rawValue, "date")
    const timeValue = normalizeDateTime(rawValue, "time")
    const setValue = extended.setValue
    const dateRef = useRef<HTMLInputElement>(null)
    const timeRef = useRef<HTMLInputElement>(null)

    const openPicker = (input: HTMLInputElement | null) => {
      if (!input) return
      if (typeof input.showPicker === "function") {
        try {
          input.showPicker()
        } catch {
          input.focus()
        }
      } else {
        input.focus()
      }
    }

    const changeDate = (date: string) => {
      if (enableTime) {
        const time = rawValue.includes("T")
          ? rawValue.split("T")[1]
          : rawValue.includes(":")
            ? rawValue
            : "00:00:00"
        setValue?.(`${date}T${time}`)
      } else {
        setValue?.(date)
      }
    }

    const changeTime = (time: string) => {
      if (enableDate) {
        const date = rawValue.includes("T")
          ? rawValue.split("T")[0]
          : rawValue.includes("-")
            ? rawValue
            : localISODate()
        setValue?.(`${date}T${time}:00`)
      } else {
        setValue?.(time)
      }
    }

    return (
      <div className="a2ui-datetime">
        {props.label && (
          <span className="a2ui-datetime-label">{props.label}</span>
        )}
        <div className="a2ui-datetime-fields">
          {enableDate && (
            <div className="a2ui-datetime-control" data-type="date">
              <button
                type="button"
                className="a2ui-datetime-field"
                aria-label={props.label ? `${props.label}（日期）` : "日期"}
                onClick={() => openPicker(dateRef.current)}
              >
                <span
                  className="a2ui-datetime-text"
                  data-empty={!dateValue}
                >
                  {dateValue
                    ? dateValue.replaceAll("-", "/")
                    : "选择日期"}
                </span>
                <CalendarDays className="a2ui-datetime-icon" />
              </button>
              <input
                ref={dateRef}
                type="date"
                className="a2ui-datetime-native"
                tabIndex={-1}
                aria-hidden="true"
                value={dateValue}
                min={normalizeDateTime(rawMin, "date") || undefined}
                max={normalizeDateTime(rawMax, "date") || undefined}
                onChange={(event) => changeDate(event.target.value)}
              />
            </div>
          )}
          {enableTime && (
            <div className="a2ui-datetime-control" data-type="time">
              <button
                type="button"
                className="a2ui-datetime-field"
                aria-label={props.label ? `${props.label}（时间）` : "时间"}
                onClick={() => openPicker(timeRef.current)}
              >
                <span
                  className="a2ui-datetime-text"
                  data-empty={!timeValue}
                >
                  {timeValue || "选择时间"}
                </span>
                <Clock className="a2ui-datetime-icon" />
              </button>
              <input
                ref={timeRef}
                type="time"
                className="a2ui-datetime-native"
                tabIndex={-1}
                aria-hidden="true"
                value={timeValue}
                min={normalizeDateTime(rawMin, "time") || undefined}
                max={normalizeDateTime(rawMax, "time") || undefined}
                onChange={(event) => changeTime(event.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    )
  }
)

const ChoicePickerComponent = createComponentImplementation(
  ChoicePickerApi,
  ({ props }) => {
    const extended = props as typeof props & {
      filterable?: boolean
      setValue?: (value: string[]) => void
    }
    const [filter, setFilter] = useState("")
    const groupName = useId()
    const multi = props.variant === "multipleSelection"
    const chips = props.displayStyle === "chips"
    const raw = props.value
    const selected = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? [raw]
        : []
    const options = (props.options ?? []).filter((option) => {
      if (!extended.filterable || !filter) return true
      return String(option.label ?? option.value)
        .toLowerCase()
        .includes(filter.toLowerCase())
    })

    const toggle = (value: string) => {
      const setValue = extended.setValue
      if (!setValue) return
      if (!multi) {
        setValue([value])
        return
      }
      setValue(
        selected.includes(value)
          ? selected.filter((item) => item !== value)
          : [...selected, value]
      )
    }

    return (
      <div className="a2ui-choice">
        {props.label && (
          <span className="a2ui-choice-label">{props.label}</span>
        )}
        {extended.filterable && (
          <input
            className="a2ui-filter-input"
            value={filter}
            placeholder="筛选选项"
            aria-label="筛选选项"
            onChange={(event) => setFilter(event.target.value)}
          />
        )}
        {chips ? (
          <div className="a2ui-choice-chips">
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                className={cn(
                  "a2ui-chip",
                  selected.includes(option.value) && "a2ui-chip-selected"
                )}
                aria-pressed={selected.includes(option.value)}
                onClick={() => toggle(option.value)}
              >
                {option.label ?? option.value}
              </button>
            ))}
          </div>
        ) : (
          <div
            className="a2ui-choice-options"
            role={multi ? "group" : "radiogroup"}
            aria-label={typeof props.label === "string" ? props.label : undefined}
          >
            {options.map((option) => {
              const checked = selected.includes(option.value)
              return (
                <label key={option.value} className="a2ui-choice-option">
                  <input
                    type={multi ? "checkbox" : "radio"}
                    name={multi ? undefined : groupName}
                    className="a2ui-choice-control"
                    checked={checked}
                    onChange={() => toggle(option.value)}
                  />
                  <span
                    className="a2ui-choice-indicator"
                    data-kind={multi ? "checkbox" : "radio"}
                  >
                    {multi ? (
                      <Check className="a2ui-choice-check" />
                    ) : (
                      <span className="a2ui-choice-dot" />
                    )}
                  </span>
                  <span className="a2ui-choice-text">
                    {option.label ?? option.value}
                  </span>
                </label>
              )
            })}
          </div>
        )}
      </div>
    )
  }
)

const baseComponents = Array.from(basicCatalog.components.values()).map(
  (component) => {
    if (component.name === "Icon") return IconComponent
    if (component.name === "Slider") return SliderComponent
    if (component.name === "DateTimeInput") return DateTimeInputComponent
    if (component.name === "ChoicePicker") return ChoicePickerComponent
    return component
  }
)

export const chatBasicCatalog = new Catalog<ReactCatalogComponent>(
  basicCatalog.id,
  "1.0",
  baseComponents,
  [...basicCatalog.functions.values()],
)
