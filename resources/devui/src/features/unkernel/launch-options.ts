export interface LaunchOptions {
  cpus: number
  memoryMiB: number
  diskGiB: number
  network: "default" | "custom" | "off"
  dns: "fakeip" | "doh"
  doh: string
  jit: boolean
  dataDisk: boolean
}

export const LAUNCH_KEY = "devui.unkernel.launch"

export const DEFAULT_DOH = "https://dns.alidns.com/resolve"

export const DEFAULT_LAUNCH: LaunchOptions = {
  cpus: 1,
  memoryMiB: 2048,
  diskGiB: 4,
  network: "default",
  dns: "fakeip",
  doh: DEFAULT_DOH,
  jit: true,
  dataDisk: true,
}

export const CPU_OPTIONS = [1, 2, 4]
export const MEMORY_OPTIONS = [1024, 2048, 4096]
export const DISK_MIN = 4
export const DISK_MAX = 12
export const DISK_OPTIONS = Array.from({ length: DISK_MAX - DISK_MIN + 1 }, (_, index) => DISK_MIN + index)

export function storedLaunch(): LaunchOptions {
  try {
    const raw = localStorage.getItem(LAUNCH_KEY)
    if (!raw) return { ...DEFAULT_LAUNCH }
    const parsed = JSON.parse(raw) as Partial<LaunchOptions>
    return {
      cpus: CPU_OPTIONS.includes(Number(parsed.cpus)) ? Number(parsed.cpus) : DEFAULT_LAUNCH.cpus,
      memoryMiB: MEMORY_OPTIONS.includes(Number(parsed.memoryMiB))
        ? Number(parsed.memoryMiB)
        : DEFAULT_LAUNCH.memoryMiB,
      diskGiB:
        Number.isInteger(Number(parsed.diskGiB)) &&
        Number(parsed.diskGiB) >= DISK_MIN &&
        Number(parsed.diskGiB) <= DISK_MAX
          ? Number(parsed.diskGiB)
          : DEFAULT_LAUNCH.diskGiB,
      network: (() => {
        const value = (parsed as Record<string, unknown>).network
        if (value === "custom" || value === "off") return value
        return value === false ? "off" : "default"
      })(),
      dns: (parsed as Record<string, unknown>).dns === "doh" ? "doh" : "fakeip",
      doh:
        typeof parsed.doh === "string" && /^https:\/\//.test(parsed.doh)
          ? parsed.doh
          : DEFAULT_LAUNCH.doh,
      jit: typeof parsed.jit === "boolean" ? parsed.jit : DEFAULT_LAUNCH.jit,
      dataDisk: typeof parsed.dataDisk === "boolean" ? parsed.dataDisk : DEFAULT_LAUNCH.dataDisk,
    }
  } catch {
    return { ...DEFAULT_LAUNCH }
  }
}


