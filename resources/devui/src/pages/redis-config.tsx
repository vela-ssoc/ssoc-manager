import { useCallback, useEffect, useRef, useState } from "react"
import {
  Eye,
  EyeOff,
  Gauge,
  MemoryStick,
  Pencil,
  Plus,
  Save,
  Server,
  Table2,
  Terminal,
  Trash2,
  X,
} from "lucide-react"
import { z } from "zod"

import {
  ConfigFieldError,
  ConfigReadonlyRow,
} from "@/components/config-panel"
import { InfoTooltip } from "@/components/info-tooltip"
import { PageHeader, SegmentedTabs } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import { redisConfigApi } from "@/features/redis-config/api"
import { RedisCliPanel } from "@/features/redis-config/cli-panel"
import { RedisInfoPanel } from "@/features/redis-config/info-panel"
import { RedisKeysBrowser } from "@/features/redis-config/keys-browser"
import type {
  RedisConfig,
  RedisConfigForm,
  RedisConfigPayload,
} from "@/features/redis-config/types"

const ADDRESS_RE = /^[^\s:,]+:\d{1,5}$/

type TabKey = "config" | "info" | "keys" | "cli"

const TABS: Array<{ value: TabKey; label: string; icon: typeof Gauge }> = [
  { value: "info", label: "运行信息", icon: Gauge },
  { value: "keys", label: "数据浏览", icon: Table2 },
  { value: "cli", label: "命令行", icon: Terminal },
]

const schema = z
  .object({
    clusterMode: z.boolean(),
    addresses: z
      .array(z.string().trim())
      .min(1, "至少填写一个地址")
      .refine(
        (list) => list.every((item) => ADDRESS_RE.test(item)),
        "地址必须是 host:port 形式，例如 127.0.0.1:6379"
      ),
    masterName: z.string().max(100, "Master 名称不能超过 100 字"),
    username: z.string().max(100, "用户名不能超过 100 字"),
    password: z.string().max(100, "密码不能超过 100 字"),
    db: z.coerce
      .number()
      .int("DB 必须是整数")
      .min(0, "DB 取值范围为 0~15")
      .max(15, "DB 取值范围为 0~15"),
  })
  .superRefine((value, ctx) => {
    if (!value.clusterMode && !value.masterName.trim() && value.addresses.length > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["addresses"],
        message: "单机模式只允许填写一个地址；多地址请开启集群模式或填写 Master 名称",
      })
    }
  })

function emptyForm(): RedisConfigForm {
  return {
    enabled: false,
    addresses: [""],
    username: "",
    password: "",
    clusterMode: false,
    masterName: "",
    db: 0,
  }
}

function toForm(config: RedisConfig | null): RedisConfigForm {
  if (!config) return emptyForm()
  return {
    enabled: config.enabled ?? false,
    addresses: config.addresses?.length ? config.addresses : [""],
    username: config.username ?? "",
    password: config.password ?? "",
    clusterMode: config.cluster_mode ?? false,
    masterName: config.master_name ?? "",
    db: config.db ?? 0,
  }
}

function modeLabel(config: RedisConfig | null): string {
  if (!config) return "单机"
  if (config.cluster_mode) {
    return config.master_name ? "集群 · 哨兵发现" : "集群"
  }
  return config.master_name ? "哨兵" : "单机"
}

function trimAddresses(list: string[]): string[] {
  return list.map((item) => item.trim()).filter(Boolean)
}

export function RedisConfigPage() {
  const [config, setConfig] = useState<RedisConfig | null>(null)
  const [form, setForm] = useState<RedisConfigForm>(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [showPassword, setShowPassword] = useState(false)
  const [activeTab, setActiveTab] = useState<TabKey>("config")
  const initialized = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await redisConfigApi.get()
      setConfig(data)
      setForm(toForm(data))
      if (!initialized.current) {
        initialized.current = true
        setActiveTab(data?.enabled ? "info" : "config")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载 Redis 配置失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const update = (patch: Partial<RedisConfigForm>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const startEdit = () => {
    setForm(toForm(config))
    setErrors({})
    setShowPassword(false)
    setActiveTab("config")
    setEditing(true)
  }

  const cancelEdit = () => {
    setForm(toForm(config))
    setErrors({})
    setShowPassword(false)
    setEditing(false)
  }

  const save = async () => {
    const parsed = schema.safeParse(form)
    if (!parsed.success) {
      const next: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "")
        if (!next[key]) next[key] = issue.message
      }
      setErrors(next)
      return
    }

    const payload: RedisConfigPayload = {
      enabled: form.enabled,
      addresses: trimAddresses(parsed.data.addresses),
      username: form.username,
      password: form.password,
      cluster_mode: form.clusterMode,
      master_name: parsed.data.masterName.trim(),
      db: form.clusterMode ? 0 : parsed.data.db,
    }

    setSaving(true)
    try {
      await redisConfigApi.upsert(payload)
      toast.success("配置已保存")
      setShowPassword(false)
      setEditing(false)
      setActiveTab(payload.enabled ? "info" : "config")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存 Redis 配置失败")
    } finally {
      setSaving(false)
    }
  }

  if (loading && !config) {
    return (
      <div className="h-full overflow-y-auto p-4">
        <div className="mx-auto flex w-full max-w-6xl animate-pulse flex-col gap-4">
          <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3">
            <div className="bg-muted size-9 shrink-0 rounded-lg" />
            <div className="grid gap-2">
              <div className="bg-muted h-3.5 w-32 rounded" />
              <div className="bg-muted h-2.5 w-44 rounded" />
            </div>
          </div>
          <div className="h-52 rounded-lg border bg-card" />
        </div>
      </div>
    )
  }

  const enabled = editing ? form.enabled : Boolean(config?.enabled)
  const status = !config && !editing ? "empty" : enabled ? "enabled" : "disabled"

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        <PageHeader
          icon={MemoryStick}
          title="Redis"
          status={status}
          info={
            <>
              <p>该配置供管理中心端连接 Redis 使用，保存后由后端读取。</p>
              <p>
                地址必须是
                <code className="bg-muted mx-1 rounded px-1 py-0.5 font-mono text-[10px]">
                  host:port
                </code>
                形式，不要带协议前缀。
              </p>
              <p>开启集群模式可填写多个种子节点；填写 Master 名称即按哨兵模式连接。</p>
            </>
          }
          tabs={
            <SegmentedTabs
              value={activeTab}
              onChange={setActiveTab}
              items={[
                { value: "config", label: "配置", icon: Server },
                ...(config?.enabled
                  ? TABS.map((tab) => ({
                    ...tab,
                    disabled: editing,
                  }))
                  : []),
              ]}
            />
          }
          actions={
            activeTab === "config" ? (
              editing ? (
                <>
                  <Button variant="outline" size="sm" disabled={saving} onClick={cancelEdit}>
                    <X /> 取消
                  </Button>
                  <Button size="sm" disabled={saving} onClick={() => void save()}>
                    <Save /> {saving ? "保存中…" : "保存"}
                  </Button>
                </>
              ) : (
                <Button variant="outline" size="sm" onClick={startEdit}>
                  <Pencil /> 编辑
                </Button>
              )
            ) : undefined
          }
        />

        {activeTab === "config" ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="flex flex-col gap-4">
              {!editing && !config ? (
                <div className="bg-card flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
                  <span className="bg-muted/40 text-muted-foreground grid size-10 place-items-center rounded-lg border">
                    <MemoryStick className="size-5" />
                  </span>
                  <div className="grid gap-1">
                    <h2 className="text-[13px] font-medium">尚未配置 Redis</h2>
                    <p className="text-muted-foreground text-xs">
                填写连接地址与 DB 后即可启用缓存服务
                    </p>
                  </div>
                  <Button size="sm" onClick={startEdit}>
                    <Pencil /> 立即配置
                  </Button>
                </div>
              ) : (
                <section className="bg-card flex flex-col overflow-hidden rounded-lg border">
                  <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
                    <Server className="text-muted-foreground size-3.5 shrink-0" />
                    <h2 className="shrink-0 text-[13px] font-medium">连接配置</h2>
                    {!editing && config && (
                      <div className="text-muted-foreground flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                        <span className="inline-flex h-5 items-center rounded border px-1.5">
                          {modeLabel(config)}
                        </span>
                        <span className="max-w-[420px] truncate font-mono">
                          {(config.addresses ?? []).join(", ")}
                        </span>
                        {config.master_name && (
                          <span className="truncate">master {config.master_name}</span>
                        )}
                        <span>DB {config.cluster_mode ? 0 : config.db}</span>
                        {config.username && <span>user {config.username}</span>}
                      </div>
                    )}

                  </div>

                  {editing ? (
                    <div className="divide-y">
                      <FieldRow
                        label="地址"
                        hint="host:port 形式，不要带 redis:// 前缀；单机填 1 个，集群 / 哨兵可填多个"
                        error={errors.addresses}
                      >
                        <div className="grid gap-1.5">
                          {form.addresses.map((address, index) => (
                            <div key={index} className="flex items-center gap-1.5">
                              <Input
                                value={address}
                                placeholder={index === 0 ? "127.0.0.1:6379" : "10.0.0.2:6379"}
                                aria-label={`地址 ${index + 1}`}
                                onChange={(event) => {
                                  const next = [...form.addresses]
                                  next[index] = event.target.value
                                  update({ addresses: next })
                                }}
                              />
                              <TooltipHint content="移除该地址">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="text-muted-foreground size-8 shrink-0"
                                  aria-label={`移除地址 ${index + 1}`}
                                  disabled={form.addresses.length <= 1}
                                  onClick={() =>
                                    update({
                                      addresses: form.addresses.filter((_, i) => i !== index),
                                    })
                                  }
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </TooltipHint>
                            </div>
                          ))}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 w-fit px-2 text-[11px]"
                            onClick={() => update({ addresses: [...form.addresses, ""] })}
                          >
                            <Plus className="size-3" /> 添加地址
                          </Button>
                        </div>
                      </FieldRow>

                      <FieldRow
                        label="Master 名称"
                        htmlFor="redis-master"
                        hint="留空为直连，填写则通过哨兵发现节点"
                        error={errors.masterName}
                      >
                        <Input
                          id="redis-master"
                          value={form.masterName}
                          placeholder="哨兵模式填写，例如 mymaster"
                          onChange={(event) => update({ masterName: event.target.value })}
                        />
                      </FieldRow>

                      <FieldRow
                        label="用户名"
                        htmlFor="redis-username"
                        hint="Redis 6+ ACL 用户名，留空为 default"
                        error={errors.username}
                      >
                        <Input
                          id="redis-username"
                          value={form.username}
                          placeholder="Redis 6+ ACL 用户名，留空为 default"
                          autoComplete="off"
                          onChange={(event) => update({ username: event.target.value })}
                        />
                      </FieldRow>

                      <FieldRow
                        label="DB"
                        htmlFor="redis-db"
                        hint={form.clusterMode ? "集群模式固定使用 DB 0" : "取值范围 0~15"}
                        error={errors.db}
                      >
                        <Input
                          id="redis-db"
                          type="number"
                          min={0}
                          max={15}
                          disabled={form.clusterMode}
                          value={form.clusterMode ? 0 : form.db}
                          onChange={(event) =>
                            update({ db: event.target.value === "" ? 0 : Number(event.target.value) })
                          }
                        />
                      </FieldRow>

                      <FieldRow label="密码" htmlFor="redis-password" error={errors.password}>
                        <div className="relative">
                          <Input
                            id="redis-password"
                            type={showPassword ? "text" : "password"}
                            value={form.password}
                            placeholder="留空表示无密码"
                            autoComplete="new-password"
                            className="pr-9"
                            onChange={(event) => update({ password: event.target.value })}
                          />
                          <button
                            type="button"
                            aria-label={showPassword ? "隐藏密码" : "显示密码"}
                            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded"
                            onClick={() => setShowPassword((visible) => !visible)}
                          >
                            {showPassword ? (
                              <EyeOff className="size-3.5" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </FieldRow>

                      <div className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium">集群模式</div>
                          <p className="text-muted-foreground mt-0.5 text-[11px]">
                        多地址种子节点，固定 DB 0
                          </p>
                        </div>
                        <Switch
                          checked={form.clusterMode}
                          label="集群模式"
                          onCheckedChange={(value) => update({ clusterMode: value })}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium">启用 Redis</div>
                          <p className="text-muted-foreground mt-0.5 text-[11px]">
                        关闭后不读取该配置
                          </p>
                        </div>
                        <Switch
                          checked={form.enabled}
                          label="启用 Redis"
                          onCheckedChange={(value) => update({ enabled: value })}
                        />
                      </div>
                    </div>
                  ) : (
                    config && (
                      <div className="divide-y px-4">
                        <ConfigReadonlyRow label="模式" value={modeLabel(config)} />
                        <ConfigReadonlyRow
                          label="地址"
                          value={(config?.addresses ?? []).join(", ")}
                          mono
                        />
                        {config?.master_name && (
                          <ConfigReadonlyRow label="Master" value={config.master_name} mono />
                        )}
                        <ConfigReadonlyRow label="用户名" value={config?.username} mono />
                        <ConfigReadonlyRow
                          label="DB"
                          value={config?.cluster_mode ? "0（集群）" : String(config?.db ?? 0)}
                          mono
                        />
                        <ConfigReadonlyRow
                          label="密码"
                          value={
                            config?.password
                              ? showPassword
                                ? config.password
                                : "••••••••"
                              : undefined
                          }
                          mono
                          action={
                            config?.password ? (
                              <TooltipHint content={showPassword ? "隐藏密码" : "显示密码"}>
                                <button
                                  type="button"
                                  aria-label={showPassword ? "隐藏密码" : "显示密码"}
                                  className="text-muted-foreground hover:text-foreground flex size-5 shrink-0 items-center justify-center rounded"
                                  onClick={() => setShowPassword((visible) => !visible)}
                                >
                                  {showPassword ? (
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
                    )
                  )}

                  {config && (
                    <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-1.5 text-[11px]">
                      <span>
                    创建时间 {config.created_at ? formatDateTime(config.created_at) : "—"}
                      </span>
                      <span>
                    更新时间 {config.updated_at ? formatDateTime(config.updated_at) : "—"}
                      </span>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-hidden">
            {activeTab === "info" && (
              <div className="h-full min-h-0 overflow-hidden">
                <RedisInfoPanel />
              </div>
            )}
            {activeTab === "keys" && (
              <div className="h-full px-4 pt-4 pb-4">
                <div className="bg-card h-full overflow-hidden rounded-lg border">
                  <RedisKeysBrowser />
                </div>
              </div>
            )}
            {activeTab === "cli" && (
              <div className="h-full px-4 pt-4 pb-4">
                <div className="bg-card h-full overflow-hidden rounded-lg border">
                  <RedisCliPanel
                    endpoint={config?.addresses?.[0]}
                    db={config?.db}
                    cluster={config?.cluster_mode}
                    master={config?.master_name}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function FieldRow({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string
  htmlFor?: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-1.5 px-4 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-center gap-1.5">
        <Label htmlFor={htmlFor} className="text-xs font-normal">
          {label}
        </Label>
        {hint && (
          <InfoTooltip label={`${label}说明`}>
            <p>{hint}</p>
          </InfoTooltip>
        )}
      </div>
      <div className="grid min-w-0 gap-1.5">
        {children}
        <ConfigFieldError message={error} />
      </div>
    </div>
  )
}
