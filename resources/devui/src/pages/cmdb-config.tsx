import { useCallback, useEffect, useState } from "react"
import {
  Database,
  Eye,
  EyeOff,
  Link2,
  Pencil,
  Save,
  Table2,
  X,
} from "lucide-react"
import { z } from "zod"

import { InfoTooltip } from "@/components/info-tooltip"
import { PageHeader, SegmentedTabs } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { cmdbConfigApi } from "@/features/cmdb-config/api"
import type { CMDBConfig, CMDBConfigForm } from "@/features/cmdb-config/types"
import { CMDMBrowsePage } from "@/pages/cmdb-browse"

const CMDB_ENDPOINT_DEFAULT = "https://yunwei.eastmoney.com/cmdb2/api/v0.1/ci/s"

const schema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(1, "地址不能为空")
    .refine(
      (value) => /^https?:\/\/[^\s]+$/i.test(value),
      "请输入有效的 HTTP/HTTPS 地址"
    ),
  key: z.string().trim().min(1, "Key 不能为空").max(100, "不能超过 100 字"),
  secret: z.string().trim().min(1, "Secret 不能为空").max(100, "不能超过 100 字"),
})

function emptyForm(): CMDBConfigForm {
  return {
    endpoint: "",
    enabled: false,
    key: "",
    secret: "",
  }
}

function toForm(config: CMDBConfig | null): CMDBConfigForm {
  if (!config) return emptyForm()
  return {
    endpoint: config.endpoint ?? "",
    enabled: config.enabled ?? false,
    key: config.key ?? "",
    secret: config.secret ?? "",
  }
}

export function CMDBConfigPage() {
  const [config, setConfig] = useState<CMDBConfig | null>(null)
  const [form, setForm] = useState<CMDBConfigForm>(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [tab, setTab] = useState<"config" | "browse">("browse")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await cmdbConfigApi.get()
      setConfig(data)
      setForm(toForm(data))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载 CMDB 配置失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const update = (patch: Partial<CMDBConfigForm>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const startEdit = () => {
    const next = toForm(config)
    setForm({
      ...next,
      enabled: config ? next.enabled : true,
      endpoint: next.endpoint || CMDB_ENDPOINT_DEFAULT,
    })
    setErrors({})
    setShowSecret(false)
    setEditing(true)
  }

  const cancelEdit = () => {
    setForm(toForm(config))
    setErrors({})
    setShowSecret(false)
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

    setSaving(true)
    try {
      await cmdbConfigApi.update({ ...form, ...parsed.data })
      toast.success("配置已保存")
      setShowSecret(false)
      setEditing(false)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存 CMDB 配置失败")
    } finally {
      setSaving(false)
    }
  }

  if (loading && !config) {
    return (
      <div className="h-full overflow-y-auto p-4">
        <div className="mx-auto flex w-full max-w-3xl animate-pulse flex-col gap-4">
          <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3">
            <div className="bg-muted size-9 shrink-0 rounded-lg" />
            <div className="grid gap-2">
              <div className="bg-muted h-3.5 w-24 rounded" />
              <div className="bg-muted h-2.5 w-40 rounded" />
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
    <div className="flex h-full flex-col">
      <PageHeader
        icon={Database}
        title="CMDB"
        status={status}
        info={
          <>
            <p>用于配置管理中心端访问 CMDB 资产数据的地址与凭证。</p>
            <p>Key 与 Secret 仅由服务端使用，不会下发到浏览器以外的系统。</p>
            <p>地址需保证管理中心端可以正常访问。</p>
          </>
        }
        tabs={
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            items={[
              { value: "browse", label: "数据浏览", icon: Table2 },
              { value: "config", label: "配置", icon: Database },
            ]}
          />
        }
        actions={
          tab === "config" ? (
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
                <Pencil /> {config ? "编辑" : "配置"}
              </Button>
            )
          ) : undefined
        }
      />

      {tab === "browse" ? (
        <div className="min-h-0 flex-1 overflow-hidden px-4 pt-4 pb-4">
          <div className="bg-card h-full overflow-hidden rounded-lg border">
            <CMDMBrowsePage embedded />
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <div className="flex w-full max-w-4xl flex-col gap-4 pt-4">

            {!editing && !config ? (
              <div className="bg-card flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
                <span className="bg-muted/40 text-muted-foreground grid size-10 place-items-center rounded-lg border">
                  <Database className="size-5" />
                </span>
                <div className="grid gap-1">
                  <h2 className="text-[13px] font-medium">尚未配置 CMDB</h2>
                  <p className="text-muted-foreground text-xs">
                配置 CMDB 服务地址与访问凭证后，管理中心端即可读取资产数据
                  </p>
                </div>
                <Button size="sm" onClick={startEdit}>
                  <Pencil /> 立即配置
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <Section icon={Link2} title="连接配置" description="CMDB 服务地址与访问凭证">
                  {editing ? (
                    <div className="divide-y">
                      <FieldRow
                        label="服务地址"
                        htmlFor="cmdb-endpoint"
                        hint="需保证管理中心端可以正常访问"
                        error={errors.endpoint}
                      >
                        <Input
                          id="cmdb-endpoint"
                          value={form.endpoint}
                          placeholder="https://cmdb.example.com"
                          onChange={(event) => update({ endpoint: event.target.value })}
                        />
                      </FieldRow>

                      <FieldRow label="Key" htmlFor="cmdb-key" error={errors.key}>
                        <Input
                          id="cmdb-key"
                          value={form.key}
                          placeholder="CMDB 访问 Key"
                          autoComplete="off"
                          onChange={(event) => update({ key: event.target.value })}
                        />
                      </FieldRow>

                      <FieldRow
                        label="Secret"
                        htmlFor="cmdb-secret"
                        error={errors.secret}
                      >
                        <div className="relative">
                          <Input
                            id="cmdb-secret"
                            type={showSecret ? "text" : "password"}
                            value={form.secret}
                            placeholder="CMDB 访问 Secret"
                            autoComplete="new-password"
                            className="pr-9"
                            onChange={(event) => update({ secret: event.target.value })}
                          />
                          <button
                            type="button"
                            aria-label={showSecret ? "隐藏 Secret" : "显示 Secret"}
                            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded"
                            onClick={() => setShowSecret((visible) => !visible)}
                          >
                            {showSecret ? (
                              <EyeOff className="size-3.5" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                          </button>
                        </div>
                      </FieldRow>

                      <div className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium">启用 CMDB</div>
                          <p className="text-muted-foreground mt-0.5 text-[11px]">
                          关闭后管理中心端不再读取 CMDB 资产数据
                          </p>
                        </div>
                        <Switch
                          checked={form.enabled}
                          label="启用 CMDB"
                          onCheckedChange={(value) => update({ enabled: value })}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="divide-y px-4">
                      <ReadonlyRow label="服务地址" value={config?.endpoint} mono />
                      <ReadonlyRow label="Key" value={config?.key} mono />
                      <ReadonlyRow
                        label="Secret"
                        value={
                          config?.secret
                            ? showSecret
                              ? config.secret
                              : "••••••••"
                            : undefined
                        }
                        mono
                        action={
                          config?.secret ? (
                            <TooltipHint content={showSecret ? "隐藏 Secret" : "显示 Secret"}>
                              <button
                                type="button"
                                aria-label={showSecret ? "隐藏 Secret" : "显示 Secret"}
                                className="text-muted-foreground hover:text-foreground flex size-5 shrink-0 items-center justify-center rounded"
                                onClick={() => setShowSecret((visible) => !visible)}
                              >
                                {showSecret ? (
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
                </Section>

                <div className="text-muted-foreground flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-[10px]">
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
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Section({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: typeof Link2
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-card overflow-hidden rounded-lg border">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="text-muted-foreground size-3.5 shrink-0" />
          <div className="min-w-0">
            <h2 className="truncate text-[13px] leading-5 font-medium">{title}</h2>
            {description && (
              <p className="text-muted-foreground truncate text-[11px] leading-4">
                {description}
              </p>
            )}
          </div>
        </div>
      </div>
      {children}
    </section>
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
  htmlFor: string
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
        <FieldError message={error} />
      </div>
    </div>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="text-destructive text-xs">{message}</p>
}

function ReadonlyRow({
  label,
  value,
  mono = false,
  action,
}: {
  label: string
  value?: string
  mono?: boolean
  action?: React.ReactNode
}) {
  const text = value && value.trim() ? value : "—"
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className="text-muted-foreground w-24 shrink-0 text-xs">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <TooltipHint content={text}>
          <span
            className={cn(
              "min-w-0 truncate text-sm",
              mono && "font-mono",
              text === "—" && "text-muted-foreground"
            )}
          >
            {text}
          </span>
        </TooltipHint>
        {action}
      </div>
    </div>
  )
}
