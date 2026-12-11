import type { KernelHandle } from "unkernel/web"

const MAPPED_KEY = "devui.unkernel.mapped"

export function basePath(): string {
  return import.meta.env.BASE_URL.endsWith("/") ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
}

export function mappedUrl(port: number): string {
  return `${window.location.origin}${basePath()}uk/${port}/`
}

export function storedMappedPorts(): number[] {
  try {
    const raw = localStorage.getItem(MAPPED_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0 && value < 65536)
  } catch {
    return []
  }
}

export function storeMappedPorts(ports: number[]) {
  try {
    localStorage.setItem(MAPPED_KEY, JSON.stringify(ports))
  } catch {
    // ignore
  }
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null

export function ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (registration) return registration
  if (!("serviceWorker" in navigator) || !window.isSecureContext) {
    return Promise.resolve(null)
  }
  registration = navigator.serviceWorker
    .register(`${basePath()}unkernel-sw.js`, { scope: basePath() })
    .catch(() => null)
  return registration
}

export function attachPortBridge(
  vm: () => KernelHandle | null,
  ports: () => number[]
): () => void {
  if (!("serviceWorker" in navigator)) return () => {}

  const onMessage = (event: MessageEvent) => {
    const data = event.data as
      | {
          type?: string
          port?: number
          path?: string
          method?: string
          headers?: Array<[string, string]>
          body?: ArrayBuffer | null
        }
      | undefined
    const reply = event.ports?.[0]
    if (!reply || data?.type !== "unkernel-port") return

    const handle = vm()
    const vsock = handle?.vsock
    const kernel = Boolean(handle && vsock)

    const fail = (status: number, title: string, message: string) => {
      reply.postMessage({
        bridge: true,
        status,
        title,
        message,
        port: data.port,
        path: data.path,
        kernel,
      })
    }

    if (!handle || !vsock) return fail(503, "内核未运行", "unkernel 页面存在，但内核没有运行或已停止。")
    const port = Number(data.port)
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      return fail(400, "端口号无效", "映射端口必须在 1–65535 之间。")
    }
    if (!ports().includes(port)) {
      return fail(403, "端口未映射", "该端口尚未在「端口映射」窗口中开启映射。")
    }

    void (async () => {
      try {
        const { connectGuest, fetchOver } = await import("unkernel/web")
        const response = await fetchOver(
          (target, opts) => connectGuest(vsock, target, { timeout: 10000, signal: opts.signal }),
          `http://127.0.0.1:${port}${data.path || "/"}`,
          {
            method: data.method || "GET",
            headers: data.headers,
            body: data.body ?? undefined,
          }
        )
        const buffer = await response.arrayBuffer()
        reply.postMessage(
          {
            status: response.status,
            statusText: response.statusText,
            headers: [...response.headers],
            body: buffer,
            kernel: true,
          },
          [buffer]
        )
      } catch (reason) {
        const raw = reason instanceof Error ? reason.message : String(reason)
        const message = /ECONNREFUSED/i.test(raw)
          ? `guest 内没有进程监听 127.0.0.1:${port}（连接被拒绝）。`
          : /ETIMEDOUT|timed out/i.test(raw)
            ? "连接 guest 超时，端口可能没有响应。"
            : raw
        fail(502, "无法连接 guest 服务", message)
      }
    })()
  }

  navigator.serviceWorker.addEventListener("message", onMessage)
  return () => navigator.serviceWorker.removeEventListener("message", onMessage)
}
