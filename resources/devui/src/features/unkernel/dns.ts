export const DEFAULT_DOH = "https://dns.alidns.com/resolve"

const FALLBACKS = [
  "https://dns.alidns.com/resolve",
  "https://doh.pub/dns-query",
  "https://dns.google/resolve",
  "https://cloudflare-dns.com/dns-query",
]

interface DohAnswer {
  type: number
  data: string
}

interface DohResponse {
  Status?: number
  Answer?: DohAnswer[]
}

async function resolveAt(endpoint: string, name: string): Promise<string[]> {
  const url = `${endpoint}?name=${encodeURIComponent(name)}&type=A`
  const response = await fetch(url, { headers: { accept: "application/dns-json" } })
  if (!response.ok) throw new Error(`${endpoint} ${response.status}`)
  const data = (await response.json()) as DohResponse
  if (data.Status && data.Status !== 0) throw new Error(`${endpoint} 状态码 ${data.Status}`)
  const addresses = (data.Answer ?? [])
    .filter((answer) => answer.type === 1)
    .map((answer) => answer.data)
  if (!addresses.length) throw new Error(`${endpoint} 无 A 记录 ${name}`)
  return addresses
}

export function createDohLookup(preferred: string): (name: string) => Promise<string[]> {
  const endpoints = [preferred, ...FALLBACKS].filter(
    (endpoint, index, list) => /^https:\/\//.test(endpoint) && list.indexOf(endpoint) === index
  )
  return async (name) => {
    let lastError: unknown = null
    for (const endpoint of endpoints) {
      try {
        return await resolveAt(endpoint, name)
      } catch (reason) {
        lastError = reason
      }
    }
    throw lastError instanceof Error ? lastError : new Error(`DoH 解析失败 ${name}`)
  }
}