import { createWriteStream, existsSync, statSync } from "node:fs"
import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const target = join(root, "public", "distros", "debian.erofs")
const url =
  process.argv[2] ??
  "https://mirror.unkernel.dev/github/pithings/unkernel/releases/download/v0.3.0-261211-8c60aa6/debian.erofs"
const expected = 77791232

if (existsSync(target)) {
  const size = statSync(target).size
  if (size === expected) {
    console.log(`已存在本地镜像：${target}（${(size / 1048576).toFixed(1)} MiB）`)
    process.exit(0)
  }
  console.warn(`本地文件大小不符（${size}），重新下载`)
}

await mkdir(dirname(target), { recursive: true })
console.log(`下载 ${url}`)

const response = await fetch(url, { headers: { Origin: "http://localhost" } })
if (!response.ok || !response.body) {
  throw new Error(`下载失败：HTTP ${response.status}`)
}

const total = Number(response.headers.get("content-length") ?? 0)
let loaded = 0
const stream = Readable.fromWeb(response.body)
stream.on("data", (chunk) => {
  loaded += chunk.length
  const percent = total ? ((loaded / total) * 100).toFixed(1) : "?"
  process.stdout.write(`\r${percent}%  ${(loaded / 1048576).toFixed(1)} MiB`)
})

await pipeline(stream, createWriteStream(target))
process.stdout.write("\n")

const size = statSync(target).size
if (size !== expected) {
  throw new Error(`镜像大小不符：${size}，期望 ${expected}`)
}
console.log(`完成：${target}（${(size / 1048576).toFixed(1)} MiB）`)

