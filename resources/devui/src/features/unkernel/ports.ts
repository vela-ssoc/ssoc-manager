import type { KernelHandle } from "unkernel/web"

export interface GuestListener {
  port: number
  address: string
  proto: "tcp" | "tcp6"
  pid?: number
  process?: string
}

const SCAN = [
  "echo @@TCP",
  "cat /proc/net/tcp /proc/net/tcp6 2>/dev/null",
  "echo @@SOCK",
  'for p in /proc/[0-9]*; do pid=${p#/proc/}; comm=$(cat "$p/comm" 2>/dev/null) || continue; for f in "$p"/fd/*; do t=$(readlink "$f" 2>/dev/null) || continue; case "$t" in socket:*) inode=$(echo "$t" | tr -dc 0-9); echo "$inode $pid $comm";; esac; done; done 2>/dev/null',
].join("; ")

function ipv4(hex: string): string {
  if (hex.length !== 8) return hex.toLowerCase()
  const bytes = [6, 4, 2, 0].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  return bytes.join(".")
}

function ipv6(hex: string): string {
  if (hex.length !== 32) return hex.toLowerCase()
  const all = hex.toLowerCase()
  if (all === "00000000000000000000000000000000") return "::"
  if (all === "00000000000000000000000001000000") return "::1"
  const words: string[] = []
  for (let index = 0; index < 32; index += 4) {
    const value = parseInt(all.slice(index, index + 4), 16)
    words.push(value.toString(16))
  }
  return words.join(":")
}

export async function listListeners(vm: KernelHandle): Promise<GuestListener[]> {
  const { stdout } = await vm.exec("sh", ["-c", SCAN])
  const tcpAt = stdout.indexOf("@@TCP")
  const sockAt = stdout.indexOf("@@SOCK")
  const tcpText = tcpAt >= 0 ? stdout.slice(tcpAt + 5, sockAt >= 0 ? sockAt : undefined) : ""
  const sockText = sockAt >= 0 ? stdout.slice(sockAt + 6) : ""

  const processes = new Map<string, { pid: number; process: string }>()
  for (const line of sockText.split("\n")) {
    const [inode, pid, ...rest] = line.trim().split(/\s+/)
    if (!inode || !pid) continue
    processes.set(inode, { pid: Number(pid), process: rest.join(" ") })
  }

  const listeners = new Map<number, GuestListener>()
  for (const line of tcpText.split("\n")) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 10 || fields[0] === "sl") continue
    if (fields[3] !== "0A") continue
    const [rawAddress, rawPort] = fields[1].split(":")
    if (!rawPort) continue
    const port = parseInt(rawPort, 16)
    if (!Number.isInteger(port) || port <= 0) continue
    const v6 = rawAddress.length === 32
    const proc = processes.get(fields[9])
    const existing = listeners.get(port)
    if (existing) {
      if (existing.address !== "0.0.0.0" && existing.address !== "::") continue
    }
    listeners.set(port, {
      port,
      address: v6 ? ipv6(rawAddress) : ipv4(rawAddress),
      proto: v6 ? "tcp6" : "tcp",
      pid: proc?.pid,
      process: proc?.process || undefined,
    })
  }
  return [...listeners.values()].sort((a, b) => a.port - b.port)
}