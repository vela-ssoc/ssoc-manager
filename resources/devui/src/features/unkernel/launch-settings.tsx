import { useCallback, useEffect, useState } from "react"
import { Cpu, EthernetPort, HardDrive, Power, type LucideIcon, Zap } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { TooltipHint } from "@/components/tooltip-hint"
import { SegmentedTabs } from "@/components/page-header"
import { cn } from "@/lib/utils"
import { formatBytes } from "@/features/broker/types"

import {
  CPU_OPTIONS,
  DEFAULT_DOH,
  DISK_OPTIONS,
  MEMORY_OPTIONS,
  type LaunchOptions,
} from "./launch-options"

type Section = "machine" | "storage" | "network"

const SECTIONS: Array<{ id: Section; label: string; icon: LucideIcon }> = [
  { id: "machine", label: "机器", icon: Cpu },
  { id: "storage", label: "存储", icon: HardDrive },
  { id: "network", label: "网络", icon: EthernetPort },
]

function SliderRow({
  label,
  hint,
  options,
  ticks,
  value,
  format,
  onChange,
  disabled = false,
}: {
  label: string
  hint?: string
  options: number[]
  ticks?: number[]
  value: number
  format: (value: number) => string
  onChange: (value: number) => void
  disabled?: boolean
}) {
  const index = Math.max(0, options.indexOf(value))
  const slider = (
    <input
      type="range"
      min={0}
      max={Math.max(0, options.length - 1)}
      step={1}
      value={index}
      disabled={disabled || options.length <= 1}
      onChange={(event) => onChange(options[Number(event.target.value)])}
      className="accent-primary w-full cursor-pointer disabled:cursor-not-allowed"
    />
  )

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        {hint ? (
          <TooltipHint content={hint}>
            <span className="text-xs">{label}</span>
          </TooltipHint>
        ) : (
          <span className="text-xs">{label}</span>
        )}
        <span className="text-muted-foreground text-[11px] tabular-nums">{format(value)}</span>
      </div>
      {slider}
      <div className="text-muted-foreground flex justify-between text-[10px] tabular-nums">
        {(ticks ?? options).map((option) => (
          <span key={option}>{format(option)}</span>
        ))}
      </div>
    </div>
  )
}

function ToggleRow({
  icon: Icon,
  label,
  checked,
  onChange,
}: {
  icon: LucideIcon
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between rounded-md border px-3 py-2">
      <span className="flex items-center gap-2 text-xs">
        <Icon className="text-muted-foreground size-3.5" />
        {label}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} label={label} />
    </div>
  )
}

export function LaunchSettings({
  options,
  multiCpu,
  wisp,
  wispPlaceholder,
  onChange,
  onWispChange,
  onStart,
  onResetDisk,
}: {
  options: LaunchOptions
  multiCpu: boolean
  wisp: string
  wispPlaceholder: string
  onChange: (patch: Partial<LaunchOptions>) => void
  onWispChange: (value: string) => void
  onStart: () => void
  onResetDisk: () => Promise<void> | void
}) {
  const [section, setSection] = useState<Section>("machine")
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null)
  const [diskSize, setDiskSize] = useState<number | undefined>(undefined)
  const [confirmReset, setConfirmReset] = useState(false)
  const cpuOptions = multiCpu ? CPU_OPTIONS : [1]

  const refreshStorage = useCallback(async () => {
    try {
      const estimate = await navigator.storage?.estimate?.()
      if (estimate) {
        setStorage({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 })
      }
    } catch {
      // ignore
    }
    try {
      const { dataDiskInfo } = await import("unkernel/web")
      const info = await dataDiskInfo()
      setDiskSize(info.size)
    } catch {
      setDiskSize(undefined)
    }
  }, [])

  useEffect(() => {
    if (section === "storage") void refreshStorage()
  }, [section, refreshStorage])

  return (
    <div className="bg-card w-full max-w-xl overflow-hidden rounded-md border">
      <div className="flex h-[380px]">
        <nav className="w-32 shrink-0 space-y-0.5 border-r p-1.5">
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-[11px] transition-colors",
                section === item.id
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
              )}
            >
              <item.icon className="size-3.5 shrink-0" />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4">
          {section === "machine" && (
            <>
              <h2 className="text-sm font-semibold">机器</h2>
              <p className="text-muted-foreground mt-0.5 text-[11px]">虚拟机与内核，开机时应用。</p>
              <div className="mt-4 space-y-5">
                <SliderRow
                  label="CPU"
                  hint={multiCpu ? "CPU 核数" : "多核需要页面开启跨源隔离（COOP/COEP）"}
                  options={cpuOptions}
                  value={options.cpus}
                  format={(value) => `${value} 核`}
                  onChange={(value) => onChange({ cpus: value })}
                />
                <SliderRow
                  label="内存"
                  options={MEMORY_OPTIONS}
                  value={options.memoryMiB}
                  format={(value) => `${value / 1024} GB`}
                  onChange={(value) => onChange({ memoryMiB: value })}
                />
                <ToggleRow
                  icon={Zap}
                  label="JIT 编译器"
                  checked={options.jit}
                  onChange={(value) => onChange({ jit: value })}
                />
              </div>
            </>
          )}

          {section === "storage" && (
            <>
              <h2 className="text-sm font-semibold">存储</h2>
              <p className="text-muted-foreground mt-0.5 text-[11px]">
                数据盘：/data 与系统改动保存在浏览器中。
              </p>
              <div className="mt-4 space-y-3">
                <ToggleRow
                  icon={HardDrive}
                  label="启用数据盘"
                  checked={options.dataDisk}
                  onChange={(value) => onChange({ dataDisk: value })}
                />
                <SliderRow
                  label="磁盘大小"
                  options={DISK_OPTIONS}
                  ticks={[DISK_OPTIONS[0], DISK_OPTIONS[DISK_OPTIONS.length - 1]]}
                  value={options.diskGiB}
                  format={(value) => `${value} GiB`}
                  disabled={!options.dataDisk}
                  onChange={(value) => onChange({ diskGiB: value })}
                />
                <p className="text-muted-foreground text-[10px] leading-relaxed">
                  重启后生效，只会增长不会缩小；空间随 /data 使用增长。
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span>站点存储（IndexedDB）</span>
                    <span className="text-muted-foreground tabular-nums">
                      {storage
                        ? `${formatBytes(storage.usage)} / ${formatBytes(storage.quota)}`
                        : "-"}
                    </span>
                  </div>
                  <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full rounded-full transition-[width] duration-500"
                      style={{
                        width: `${
                          storage && storage.quota
                            ? Math.min(100, (storage.usage / storage.quota) * 100)
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <div className="text-muted-foreground text-[10px]">
                    数据盘 {diskSize ? formatBytes(diskSize) : "未创建"} ·{" "}
                    {options.dataDisk ? "IndexedDB" : "未启用"}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-red-600/40 text-red-600 hover:bg-red-600/10 dark:text-red-400"
                    onClick={async () => {
                      if (!confirmReset) {
                        setConfirmReset(true)
                        return
                      }
                      setConfirmReset(false)
                      await onResetDisk()
                      void refreshStorage()
                    }}
                  >
                    {confirmReset ? "确认清空？" : "重置数据盘"}
                  </Button>
                  {confirmReset && (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>
                      取消
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}

          {section === "network" && (
            <>
              <h2 className="text-sm font-semibold">网络</h2>
              <p className="text-muted-foreground mt-0.5 text-[11px]">客户机通过 WISP 代理访问外网。</p>
              <div className="mt-4 space-y-3">
                <div className="space-y-2">
                  <span className="text-xs">网络模式</span>
                  <SegmentedTabs
                    value={options.network}
                    onChange={(value) => onChange({ network: value })}
                    items={[
                      { value: "default", label: "默认" },
                      { value: "custom", label: "自定义" },
                      { value: "off", label: "关闭" },
                    ]}
                  />
                </div>

                {options.network === "custom" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="launch-wisp" className="text-muted-foreground text-[11px]">
                      WISP 服务器
                    </Label>
                    <Input
                      id="launch-wisp"
                      value={wisp}
                      spellCheck={false}
                      placeholder={wispPlaceholder}
                      onChange={(event) => onWispChange(event.target.value)}
                      className="h-8 font-mono text-[11px]"
                    />
                  </div>
                )}

                {options.network !== "off" && (
                  <div className="space-y-2">
                    <span className="text-xs">DNS 模式</span>
                    <SegmentedTabs
                      value={options.dns}
                      onChange={(value) => onChange({ dns: value })}
                      items={[
                        { value: "fakeip", label: "Fake-IP" },
                        { value: "doh", label: "本地解析" },
                      ]}
                    />
                    <p className="text-muted-foreground text-[10px] leading-relaxed">
                      {options.dns === "fakeip"
                        ? "域名交给 WISP 服务器解析，guest 只看到 198.18.0.0/15 的占位地址。"
                        : "在浏览器里用 DoH 解析出真实 IP，再由 WISP 按地址连接。"}
                    </p>
                    {options.dns === "doh" && (
                      <div className="space-y-1.5">
                        <Label htmlFor="launch-doh" className="text-muted-foreground text-[11px]">
                          DoH 服务器
                        </Label>
                        <Input
                          id="launch-doh"
                          value={options.doh}
                          spellCheck={false}
                          placeholder={DEFAULT_DOH}
                          onChange={(event) => onChange({ doh: event.target.value })}
                          className="h-8 font-mono text-[11px]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {options.network === "default" && (
                  <p className="text-muted-foreground font-mono text-[11px]">{wispPlaceholder}</p>
                )}

                {options.network === "off" && (
                  <p className="text-muted-foreground text-[11px]">不创建网络设备，guest 无外网。</p>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex justify-end border-t px-3 py-2">
        <Button size="sm" onClick={onStart}>
          <Power className="size-3.5" />
          开机
        </Button>
      </div>
    </div>
  )
}






