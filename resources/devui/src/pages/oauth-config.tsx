import { useCallback, useEffect, useState } from "react"
import {
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Route,
  Save,
  ShieldCheck,
  Tags,
  Trash2,
  X,
} from "lucide-react"
import { z } from "zod"

import { InfoTooltip } from "@/components/info-tooltip"
import { PageHeader } from "@/components/page-header"
import { TooltipHint } from "@/components/tooltip-hint"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { formatDateTime } from "@/lib/format"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"
import { oauthConfigApi } from "@/features/oauth-config/api"
import type {
  OAuthConfig,
  OAuthConfigForm,
} from "@/features/oauth-config/types"

const urlSchema = z
  .string()
  .trim()
  .min(1, "地址不能为空")
  .refine(
    (value) => /^https?:\/\/[^\s]+$/i.test(value),
    "请输入有效的 HTTP/HTTPS 地址"
  )

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "显示名称至少 2 个字")
    .max(10, "显示名称不能超过 10 个字"),
  client_id: z.string().trim().min(1, "Client ID 不能为空").max(100, "不能超过 100 字"),
  client_secret: z
    .string()
    .trim()
    .min(1, "Client Secret 不能为空")
    .max(100, "不能超过 100 字"),
  authorization_endpoint: urlSchema,
  token_endpoint: urlSchema,
  userinfo_endpoint: urlSchema,
  redirect_uris: z
    .array(urlSchema)
    .min(1, "至少配置一个回调地址")
    .max(100, "回调地址不能超过 100 个"),
  scopes: z
    .array(
      z
        .string()
        .trim()
        .min(1, "授权范围不能为空")
        .max(10, "每个授权范围不能超过 10 字")
    )
    .max(10, "授权范围不能超过 10 个"),
})

const OAUTH_ENDPOINT_DEFAULTS = {
  authorization_endpoint:
    "https://dongdong-auth.eastmoney.com/dongdong-auth/login",
  token_endpoint:
    "https://dongdong-auth.eastmoney.com/dongdong-auth/oauth2/token",
  userinfo_endpoint:
    "https://dongdong-auth.eastmoney.com/dongdong-auth/userinfo",
}

function withEndpointDefaults(form: OAuthConfigForm): OAuthConfigForm {
  return {
    ...form,
    authorization_endpoint:
      form.authorization_endpoint || OAUTH_ENDPOINT_DEFAULTS.authorization_endpoint,
    token_endpoint:
      form.token_endpoint || OAUTH_ENDPOINT_DEFAULTS.token_endpoint,
    userinfo_endpoint:
      form.userinfo_endpoint || OAUTH_ENDPOINT_DEFAULTS.userinfo_endpoint,
  }
}

function withRedirectDefault(rows: string[]): string[] {
  return rows.some((item) => item.trim()) ? rows : [window.location.origin]
}

function emptyForm(): OAuthConfigForm {
  return {
    name: "",
    enabled: false,
    client_id: "",
    client_secret: "",
    authorization_endpoint: "",
    token_endpoint: "",
    userinfo_endpoint: "",
    redirect_uris: [""],
    scopes: [],
  }
}

function toForm(config: OAuthConfig | null): OAuthConfigForm {
  if (!config) return emptyForm()
  return {
    name: config.name ?? "",
    enabled: config.enabled ?? false,
    client_id: config.client_id ?? "",
    client_secret: config.client_secret ?? "",
    authorization_endpoint: config.authorization_endpoint ?? "",
    token_endpoint: config.token_endpoint ?? "",
    userinfo_endpoint: config.userinfo_endpoint ?? "",
    redirect_uris: config.redirect_uris?.length
      ? [...config.redirect_uris]
      : [""],
    scopes: config.scopes ?? [],
  }
}

export function OAuthConfigPage() {
  const [config, setConfig] = useState<OAuthConfig | null>(null)
  const [form, setForm] = useState<OAuthConfigForm>(emptyForm)
  const [redirectRows, setRedirectRows] = useState<string[]>([""])
  const [scopeRows, setScopeRows] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [showSecret, setShowSecret] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await oauthConfigApi.get()
      setConfig(data)
      const next = toForm(data)
      setForm(next)
      setRedirectRows(next.redirect_uris.length ? [...next.redirect_uris] : [""])
      setScopeRows([...next.scopes])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加载身份验证配置失败")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const update = (patch: Partial<OAuthConfigForm>) =>
    setForm((prev) => ({ ...prev, ...patch }))

  const startEdit = () => {
    const base = withEndpointDefaults(toForm(config))
    const next: OAuthConfigForm = {
      ...base,
      enabled: config ? base.enabled : true,
      redirect_uris: withRedirectDefault(base.redirect_uris),
    }
    setForm(next)
    setRedirectRows([...next.redirect_uris])
    setScopeRows([...next.scopes])
    setErrors({})
    setShowSecret(false)
    setEditing(true)
  }

  const cancelEdit = () => {
    const next = toForm(config)
    setForm(next)
    setRedirectRows(next.redirect_uris.length ? [...next.redirect_uris] : [""])
    setScopeRows([...next.scopes])
    setErrors({})
    setShowSecret(false)
    setEditing(false)
  }

  const save = async () => {
    const redirectUris = redirectRows.map((item) => item.trim()).filter(Boolean)
    const scopes = scopeRows.map((item) => item.trim()).filter(Boolean)
    const candidate: OAuthConfigForm = {
      ...form,
      redirect_uris: redirectUris,
      scopes,
    }
    const parsed = schema.safeParse(candidate)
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
      await oauthConfigApi.update({ ...candidate, ...parsed.data })
      toast.success("配置已保存")
      setShowSecret(false)
      setEditing(false)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "保存身份验证配置失败")
    } finally {
      setSaving(false)
    }
  }

  const addRedirect = () => setRedirectRows((rows) => [...rows, ""])
  const removeRedirect = (index: number) =>
    setRedirectRows((rows) => rows.filter((_, i) => i !== index))

  const addScope = () =>
    setScopeRows((rows) => (rows.length >= 10 ? rows : [...rows, ""]))
  const removeScope = (index: number) =>
    setScopeRows((rows) => rows.filter((_, i) => i !== index))

  if (loading && !config) {
    return (
      <div className="h-full overflow-y-auto p-4">
        <div className="mx-auto flex w-full max-w-3xl animate-pulse flex-col gap-4">
          <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-3">
            <div className="bg-muted size-9 shrink-0 rounded-lg" />
            <div className="grid gap-2">
              <div className="bg-muted h-3.5 w-28 rounded" />
              <div className="bg-muted h-2.5 w-40 rounded" />
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <div className="h-32 rounded-lg border bg-card" />
            <div className="h-48 rounded-lg border bg-card" />
            <div className="h-28 rounded-lg border bg-card" />
            <div className="h-20 rounded-lg border bg-card" />
          </div>
        </div>
      </div>
    )
  }

  const enabled = editing ? form.enabled : Boolean(config?.enabled)
  const status = !config && !editing ? "empty" : enabled ? "enabled" : "disabled"
  const redirects = config?.redirect_uris ?? []
  const scopes = config?.scopes ?? []

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        icon={ShieldCheck}
        title="身份验证"
        status={status}
        info={
          <>
            <p>用于配置登录页使用的咚咚统一认证服务。</p>
            <p>显示名称会作为登录页 OAuth 登录方式的名称，推荐填写 2-5 个字。</p>
            <p>回调地址需要与 OAuth 应用中登记的地址保持一致。</p>
            <p>Client Secret 仅由服务端用于换取访问令牌。</p>
            <p>OAuth 端点需保证管理中心端可以正常访问。</p>
          </>
        }
        actions={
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
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex w-full max-w-4xl flex-col gap-4">

          {!editing && !config ? (
            <div className="bg-card flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center">
              <span className="bg-muted/40 text-muted-foreground grid size-10 place-items-center rounded-lg border">
                <ShieldCheck className="size-5" />
              </span>
              <div className="grid gap-1">
                <h2 className="text-[13px] font-medium">尚未配置身份验证</h2>
                <p className="text-muted-foreground text-xs">
                配置 OAuth 应用后，登录页可使用授权服务登录
                </p>
              </div>
              <Button size="sm" onClick={startEdit}>
                <Pencil /> 立即配置
              </Button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-4">
              <Section
                icon={KeyRound}
                title="基础配置"
                description="登录页展示的应用信息与凭证"
              >
                {editing ? (
                  <div className="divide-y">
                    <FieldRow
                      label="显示名称"
                      htmlFor="oauth-name"
                      hint="显示在登录页的登录方式名称，推荐 2-5 个字"
                      error={errors.name}
                    >
                      <Input
                        id="oauth-name"
                        value={form.name}
                        placeholder="例如：咚咚认证"
                        onChange={(event) => update({ name: event.target.value })}
                      />
                    </FieldRow>
                    <FieldRow
                      label="Client ID"
                      htmlFor="oauth-client-id"
                      error={errors.client_id}
                    >
                      <Input
                        id="oauth-client-id"
                        value={form.client_id}
                        placeholder="OAuth 应用客户端 ID"
                        onChange={(event) => update({ client_id: event.target.value })}
                      />
                    </FieldRow>
                    <FieldRow
                      label="Client Secret"
                      htmlFor="oauth-client-secret"
                      error={errors.client_secret}
                    >
                      <div className="relative">
                        <Input
                          id="oauth-client-secret"
                          type={showSecret ? "text" : "password"}
                          value={form.client_secret}
                          placeholder="OAuth 应用客户端密钥"
                          autoComplete="new-password"
                          className="pr-9"
                          onChange={(event) =>
                            update({ client_secret: event.target.value })
                          }
                        />
                        <button
                          type="button"
                          aria-label={showSecret ? "隐藏密钥" : "显示密钥"}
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
                        <div className="text-[13px] font-medium">启用 OAuth 登录</div>
                        <p className="text-muted-foreground mt-0.5 text-[11px]">
                          关闭后登录页将隐藏 OAuth 入口，依赖 OAuth 的用户无法登录
                        </p>
                      </div>
                      <Switch
                        checked={form.enabled}
                        label="启用 OAuth 登录"
                        onCheckedChange={(value) => update({ enabled: value })}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="divide-y">
                    <ReadonlyRow label="显示名称" value={config?.name} />
                    <ReadonlyRow label="Client ID" value={config?.client_id} mono />
                    <ReadonlyRow
                      label="Client Secret"
                      value={
                        config?.client_secret
                          ? showSecret
                            ? config.client_secret
                            : "••••••••"
                          : undefined
                      }
                      mono
                      action={
                        config?.client_secret ? (
                          <TooltipHint content={showSecret ? "隐藏密钥" : "显示密钥"}>
                            <button
                              type="button"
                              aria-label={showSecret ? "隐藏密钥" : "显示密钥"}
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

              <Section
                icon={Link2}
                title="OAuth 端点"
                description="授权服务提供的标准 OAuth 地址"
              >
                {editing ? (
                  <div className="divide-y">
                    <FieldRow
                      label="授权端点"
                      htmlFor="oauth-authorization-endpoint"
                      error={errors.authorization_endpoint}
                    >
                      <Input
                        id="oauth-authorization-endpoint"
                        value={form.authorization_endpoint}
                        placeholder="https://auth.example.com/oauth/authorize"
                        onChange={(event) =>
                          update({ authorization_endpoint: event.target.value })
                        }
                      />
                    </FieldRow>
                    <FieldRow
                      label="令牌端点"
                      htmlFor="oauth-token-endpoint"
                      error={errors.token_endpoint}
                    >
                      <Input
                        id="oauth-token-endpoint"
                        value={form.token_endpoint}
                        placeholder="https://auth.example.com/oauth/token"
                        onChange={(event) =>
                          update({ token_endpoint: event.target.value })
                        }
                      />
                    </FieldRow>
                    <FieldRow
                      label="用户信息端点"
                      htmlFor="oauth-userinfo-endpoint"
                      error={errors.userinfo_endpoint}
                    >
                      <Input
                        id="oauth-userinfo-endpoint"
                        value={form.userinfo_endpoint}
                        placeholder="https://auth.example.com/oauth/userinfo"
                        onChange={(event) =>
                          update({ userinfo_endpoint: event.target.value })
                        }
                      />
                    </FieldRow>
                  </div>
                ) : (
                  <div className="divide-y">
                    <ReadonlyRow
                      label="授权端点"
                      value={config?.authorization_endpoint}
                      mono
                    />
                    <ReadonlyRow
                      label="令牌端点"
                      value={config?.token_endpoint}
                      mono
                    />
                    <ReadonlyRow
                      label="用户信息端点"
                      value={config?.userinfo_endpoint}
                      mono
                    />
                  </div>
                )}
              </Section>

              <Section
                icon={Route}
                title="回调地址"
                description="至少一个，需与 OAuth 应用登记的地址一致"
                actions={
                  editing ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addRedirect}
                    >
                      <Plus /> 添加
                    </Button>
                  ) : undefined
                }
              >
                {editing ? (
                  <div className="grid gap-2 p-4">
                    {redirectRows.map((row, index) => (
                      <div key={index} className="grid grid-cols-[1fr_auto] gap-2">
                        <Input
                          aria-label={`回调地址 ${index + 1}`}
                          value={row}
                          placeholder="https://example.com/oauth/callback"
                          onChange={(event) => {
                            const next = [...redirectRows]
                            next[index] = event.target.value
                            setRedirectRows(next)
                          }}
                        />
                        <TooltipHint content="移除回调地址">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive size-8"
                            aria-label="移除回调地址"
                            onClick={() => removeRedirect(index)}
                          >
                            <Trash2 />
                          </Button>
                        </TooltipHint>
                      </div>
                    ))}
                    {redirectRows.length === 0 && (
                      <p className="text-muted-foreground text-xs">
                        暂无回调地址，请至少添加一个
                      </p>
                    )}
                    <FieldError message={errors.redirect_uris} />
                  </div>
                ) : redirects.length === 0 ? (
                  <p className="text-muted-foreground px-4 py-6 text-xs">暂无回调地址</p>
                ) : (
                  <div className="divide-y">
                    {redirects.map((uri) => (
                      <div
                        key={uri}
                        className="hover:bg-accent/40 flex items-center gap-2 px-4 py-2 transition-colors"
                      >
                        <span className="bg-green-500/70 size-1.5 shrink-0 rounded-full" />
                        <TooltipHint content={uri}>
                          <span className="min-w-0 flex-1 truncate font-mono text-xs">
                            {uri}
                          </span>
                        </TooltipHint>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              <Section
                icon={Tags}
                title="授权范围"
                description="可选，最多 10 个，每个不超过 10 个字符"
                actions={
                  editing ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={scopeRows.length >= 10}
                      onClick={addScope}
                    >
                      <Plus /> 添加
                    </Button>
                  ) : undefined
                }
              >
                {editing ? (
                  <div className="grid gap-2 p-4">
                    {scopeRows.map((row, index) => (
                      <div key={index} className="grid grid-cols-[1fr_auto] gap-2">
                        <Input
                          aria-label={`授权范围 ${index + 1}`}
                          value={row}
                          placeholder="例如 openid"
                          onChange={(event) => {
                            const next = [...scopeRows]
                            next[index] = event.target.value
                            setScopeRows(next)
                          }}
                        />
                        <TooltipHint content="移除授权范围">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive size-8"
                            aria-label="移除授权范围"
                            onClick={() => removeScope(index)}
                          >
                            <Trash2 />
                          </Button>
                        </TooltipHint>
                      </div>
                    ))}
                    {scopeRows.length === 0 && (
                      <p className="text-muted-foreground text-xs">
                        暂无授权范围，可按需添加
                      </p>
                    )}
                    <FieldError message={errors.scopes} />
                  </div>
                ) : scopes.length === 0 ? (
                  <p className="text-muted-foreground px-4 py-6 text-xs">暂无授权范围</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 px-4 py-3">
                    {scopes.map((scope) => (
                      <span
                        key={scope}
                        className="bg-muted/40 text-muted-foreground inline-flex h-5 items-center rounded border px-1.5 font-mono text-[10px]"
                      >
                        {scope}
                      </span>
                    ))}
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
    </div>
  )
}

function Section({
  icon: Icon,
  title,
  description,
  actions,
  children,
}: {
  icon: typeof KeyRound
  title: string
  description?: string
  actions?: React.ReactNode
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
        {actions}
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
    <div className="flex items-center justify-between gap-4 px-4 py-2.5">
      <span className="text-muted-foreground w-28 shrink-0 text-xs">{label}</span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
        <TooltipHint content={text}>
          <span
            className={cn(
              "min-w-0 truncate text-[13px]",
              mono && "font-mono text-xs",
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