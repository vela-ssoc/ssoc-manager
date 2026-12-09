import { Boxes, Loader2, Package, Settings2 } from "lucide-react"

import { DetailField } from "@/components/detail-field"
import { FieldGrid, SectionPanel } from "@/components/section-panel"
import { TooltipHint } from "@/components/tooltip-hint"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { BuildInfo, BuildModuleInfo } from "./types"

export function BuildInfoView({
  info,
  loading = false,
}: {
  info: BuildInfo | null
  loading?: boolean
}) {
  return (
    <div className="flex w-full flex-col gap-3">
      <SectionPanel
        icon={Package}
        title="编译信息"
        description="当前程序的构建版本与源码信息"
        actions={
          loading ? (
            <Loader2 className="text-muted-foreground size-3.5 animate-spin" />
          ) : undefined
        }
      >
        {info ? (
          <FieldGrid>
            <DetailField label="版本号" value={info.version} />
            <DetailField label="修订版本" value={info.revision} mono />
            <DetailField
              label="平台"
              value={[info.goos, info.goarch].filter(Boolean).join("/")}
            />
            <DetailField label="包路径" value={info.module} mono />
            <DetailField label="运行用户" value={info.username} />
            <DetailField label="工作目录" value={info.workdir} mono />
            <DetailField
              label="提交时间"
              value={info.committed_at ? formatDateTime(info.committed_at) : undefined}
            />
            {info.build_info?.GoVersion && (
              <DetailField label="Go 版本" value={info.build_info.GoVersion} mono />
            )}
          </FieldGrid>
        ) : (
          <p className="text-muted-foreground text-xs">
            {loading ? "正在加载编译信息…" : "无法获取编译信息"}
          </p>
        )}
      </SectionPanel>

      {info && <BuildInfoDetail buildInfo={info.build_info} />}
    </div>
  )
}

function BuildInfoDetail({ buildInfo }: { buildInfo?: BuildModuleInfo }) {
  if (!buildInfo) return null

  const main = buildInfo.Main
  const deps = buildInfo.Deps ?? []
  const settings = buildInfo.Settings ?? []

  return (
    <>
      {main?.Path && (
        <SectionPanel icon={Package} title="主模块" bodyClassName="p-0">
          <table className="w-full table-fixed text-xs">
            <thead>
              <tr className="text-muted-foreground border-b text-[10px]">
                <th className="px-3 py-1.5 text-left font-medium">模块</th>
                <th className="w-64 px-3 py-1.5 text-left font-medium">版本</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-3 py-2">
                  <TooltipHint content={main.Path}>
                    <div className="truncate font-mono">{main.Path}</div>
                  </TooltipHint>
                </td>
                <td className="px-3 py-2">
                  <span className="text-muted-foreground truncate font-mono">
                    {main.Version || "（本地）"}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </SectionPanel>
      )}

      {settings.length > 0 && (
        <SectionPanel
          icon={Settings2}
          title="编译设置"
          description={`${settings.length} 项`}
          bodyClassName="max-h-80 overflow-y-auto p-0"
        >
          <table className="w-full table-fixed text-xs">
            <thead className="bg-card sticky top-0 z-10">
              <tr className="text-muted-foreground border-b text-[10px]">
                <th className="w-56 px-3 py-1.5 text-left font-medium">键</th>
                <th className="px-3 py-1.5 text-left font-medium">值</th>
              </tr>
            </thead>
            <tbody>
              {settings.map((item) => (
                <tr key={item.Key} className="hover:bg-muted/30 border-b last:border-b-0">
                  <td className="px-3 py-1.5 font-mono">{item.Key}</td>
                  <td className="px-3 py-1.5">
                    <TooltipHint content={item.Value}>
                      <div className="truncate font-mono">{item.Value || "—"}</div>
                    </TooltipHint>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionPanel>
      )}

      {deps.length > 0 && (
        <SectionPanel
          icon={Boxes}
          title="依赖模块"
          description={`${deps.length} 项`}
          bodyClassName="max-h-96 overflow-y-auto p-0"
        >
          <table className="w-full table-fixed text-xs">
            <thead className="bg-card sticky top-0 z-10">
              <tr className="text-muted-foreground border-b text-[10px]">
                <th className="px-3 py-1.5 text-left font-medium">模块</th>
                <th className="w-56 px-3 py-1.5 text-left font-medium">版本</th>
                <th className="w-64 px-3 py-1.5 text-left font-medium">校验和</th>
              </tr>
            </thead>
            <tbody>
              {deps.map((dep, index) => (
                <tr
                  key={`${dep.Path}-${index}`}
                  className="hover:bg-muted/30 border-b last:border-b-0"
                >
                  <td className="px-3 py-1.5">
                    <TooltipHint content={dep.Path ?? "—"}>
                      <a
                        href={goPkgDevUrl(dep.Path, dep.Version)}
                        target="_blank"
                        rel="noreferrer"
                        className={cn(
                          "text-foreground block truncate font-mono hover:underline",
                          "underline-offset-2"
                        )}
                      >
                        {dep.Path || "—"}
                      </a>
                    </TooltipHint>
                  </td>
                  <td className="px-3 py-1.5">
                    <TooltipHint content={dep.Version ?? "—"}>
                      <div className="text-muted-foreground truncate font-mono">
                        {dep.Version || "—"}
                      </div>
                    </TooltipHint>
                  </td>
                  <td className="px-3 py-1.5">
                    <TooltipHint content={dep.Sum ?? "—"}>
                      <div className="text-muted-foreground truncate font-mono">
                        {dep.Sum || "—"}
                      </div>
                    </TooltipHint>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionPanel>
      )}
    </>
  )
}

function goPkgDevUrl(path?: string, version?: string): string {
  if (!path) return "https://pkg.go.dev/"
  return version
    ? `https://pkg.go.dev/${path}@${version}`
    : `https://pkg.go.dev/${path}`
}