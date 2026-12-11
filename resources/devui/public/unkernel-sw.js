const PREFIX = new URL("uk/", self.location.href).pathname

self.addEventListener("install", () => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX)) return
  event.respondWith(handle(event.request, url))
})

async function handle(request, url) {
  const rest = url.pathname.slice(PREFIX.length)
  const slash = rest.indexOf("/")
  const port = Number(slash === -1 ? rest : rest.slice(0, slash))
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    return errorPage(400, "端口号无效", "访问地址应为 /uk/<端口>/，端口范围 1–65535。", {
      请求路径: url.pathname + url.search,
    })
  }

  const path = (slash === -1 ? "/" : rest.slice(slash)) + url.search
  const windows = (
    await self.clients.matchAll({ type: "window", includeUncontrolled: true })
  ).filter((client) => {
    try {
      return /\/unkernel\/?$/.test(new URL(client.url).pathname)
    } catch {
      return false
    }
  })
  if (!windows.length) {
    return errorPage(
      503,
      "没有正在运行的 unkernel 页面",
      "端口映射依赖 unkernel 页面内的内核，请打开 /unkernel 并保持该标签页处于打开状态后重试。",
      { 端口: String(port), 请求路径: path }
    )
  }

  let body = null
  if (request.method !== "GET" && request.method !== "HEAD") {
    body = await request.arrayBuffer()
  }
  const message = {
    type: "unkernel-port",
    port,
    path,
    method: request.method,
    headers: [...request.headers],
    body,
  }

  const result = await firstReply(windows, message)
  if (result) return buildResponse(result)
  return errorPage(
    502,
    "unkernel 页面没有响应",
    "页面在 10 秒内没有应答。请确认内核仍在运行，然后刷新重试。",
    { 端口: String(port), 请求路径: path }
  )
}

function firstReply(clients, message) {
  return new Promise((resolve) => {
    let remaining = clients.length
    let fallback = null
    let settled = false
    const settle = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    for (const client of clients) {
      ask(client, message).then((value) => {
        if (settled) return
        if (value && value.kernel) return settle(value)
        if (value && !fallback) fallback = value
        if (--remaining === 0) settle(fallback)
      })
    }
  })
}

function ask(client, message) {
  return new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => resolve(null), 10000)
    channel.port1.onmessage = (event) => {
      clearTimeout(timer)
      resolve(event.data)
    }
    client.postMessage(message, [channel.port2])
  })
}

const SKIP = new Set([
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "connection",
  "keep-alive",
])

function buildResponse(data) {
  if (data.bridge) {
    return errorPage(
      data.status || 502,
      data.title || "unkernel 未能完成该请求",
      data.message || "请确认端口对应的服务正在 guest 内运行。",
      { 端口: String(data.port ?? ""), 请求路径: data.path ?? "" }
    )
  }
  const headers = new Headers()
  for (const [name, value] of data.headers || []) {
    if (SKIP.has(name.toLowerCase())) continue
    try {
      headers.set(name, value)
    } catch {
      // ignore forbidden response headers (e.g. set-cookie)
    }
  }
  const statusText =
    typeof data.statusText === "string" && /^[\x20-\x7e]*$/.test(data.statusText)
      ? data.statusText
      : ""
  const redirect = data.status >= 300 && data.status < 400
  if (redirect) {
    return new Response(null, { status: data.status, statusText, headers })
  }
  return new Response(data.body ? new Uint8Array(data.body) : null, {
    status: data.status,
    statusText,
    headers,
  })
}

const TITLES = {
  400: ["400", "请求无效", "Bad Request"],
  403: ["403", "端口未映射", "Forbidden"],
  404: ["404", "未找到", "Not Found"],
  502: ["502", "网关错误", "Bad Gateway"],
  503: ["503", "服务不可用", "Service Unavailable"],
}

const STYLE = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:32px;
  background:#f6f7f8;color:#16181b;
  font:14px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",
    Arial,"PingFang SC","Microsoft YaHei",sans-serif}
.card{width:min(600px,100%);border:1px solid #e4e5e7;background:#fff;border-radius:7px;
  padding:32px;box-shadow:0 1px 2px rgba(16,17,18,.04),0 8px 24px rgba(16,17,18,.04)}
.brand{display:flex;align-items:center;gap:8px;margin:0;font-size:11px;letter-spacing:.1em;
  text-transform:uppercase;color:#8a8f98}
.brand::before{content:"";width:8px;height:8px;border-radius:50%;background:#d70a53}
h1{margin:20px 0 2px;font-size:44px;font-weight:600;letter-spacing:-.03em;line-height:1.1}
h1 .code{color:#d70a53;margin-right:14px;font-variant-numeric:tabular-nums}
.phrase{margin:0;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#8a8f98}
.message{margin:22px 0 0;font-size:14.5px}
.subtitle{margin:20px 0 0;font-size:15px;font-weight:600}
.message+.message{margin-top:8px}
dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 18px;
  margin:24px 0 0;padding:18px 0 0;border-top:1px solid #ededee;font-size:12px}
dt{color:#8a8f98}
dd{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;
  color:#3f4349;word-break:break-all}
footer{margin-top:24px;padding-top:14px;border-top:1px solid #ededee;font-size:11px;color:#8a8f98;
  display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap}
@media (prefers-color-scheme:dark){
  body{background:#0a0b0d;color:#e7e8ea}
  .card{background:#121316;border-color:#24262a;box-shadow:none}
  .message{color:#d3d5d8}
  dl,footer{border-color:#24262a}
  dd{color:#c3c6ca}
}
`

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;"
    if (char === "<") return "&lt;"
    if (char === ">") return "&gt;"
    if (char === '"') return "&quot;"
    return "&#39;"
  })
}

function formatTime(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0")
  const offset = -date.getTimezoneOffset()
  const sign = offset >= 0 ? "+" : "-"
  const zone = `GMT${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${zone}`
}

function errorPage(status, title, message, detail) {
  const [code, label, phrase] = TITLES[status] ?? [String(status), "请求失败", ""]
  const rows = Object.entries(detail || {})
    .filter(([, value]) => value)
    .map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`)
    .join("")
  const subtitle = title && title !== label ? `<p class="subtitle">${escapeHtml(title)}</p>` : ""
  const time = formatTime()
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${code} ${escapeHtml(label)} · unkernel</title>
<style>${STYLE}</style>
</head>
<body>
<main class="card">
  <p class="brand">unkernel · 端口映射</p>
  <h1><span class="code">${code}</span>${escapeHtml(label)}</h1>
  <p class="phrase">${escapeHtml(phrase)}</p>
  ${subtitle}
  <p class="message">${escapeHtml(message)}</p>
  <dl>${rows}</dl>
  <footer><span>${time}</span></footer>
</main>
</body>
</html>`
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  })
}

