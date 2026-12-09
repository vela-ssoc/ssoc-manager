import { useEffect, useState } from "react"

const ICON_BASE = `${import.meta.env.BASE_URL}/icons/`
const IMAGE_RES_BASE = `${import.meta.env.BASE_URL}/icons/imageres/`
const MIME_TYPES_BASE = `${import.meta.env.BASE_URL}/icons/mimetypes/`

const IMAGE_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "avif", "svg",
])

const FONT_EXTENSIONS = new Set([
  "ttf", "otf", "woff", "woff2", "eot",
])

const ARCHIVE_EXTENSIONS = new Set([
  "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "lz", "lz4",
  "zst", "cab", "iso", "jar", "war", "ear",
])

const AUDIO_EXTENSIONS = new Set([
  "mp3", "wav", "flac", "aac", "ogg", "oga", "m4a", "wma", "aiff", "ape",
])

const VIDEO_EXTENSIONS = new Set([
  "mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "mpg", "mpeg",
  "rmvb", "3gp", "rm",
])

const DOC_EXTENSIONS = new Set([
  "doc", "docx", "rtf", "odt", "pages", "wps",
])

const SPREADSHEET_EXTENSIONS = new Set([
  "xls", "xlsx", "xlsm", "xlsb", "ods", "numbers", "et",
])

const SLIDE_EXTENSIONS = new Set([
  "ppt", "pptx", "pps", "ppsx", "odp", "key", "dps",
])

const INSTALLER_EXTENSIONS = new Set([
  "msi", "msix", "appx", "dmg", "pkg", "deb", "rpm", "apk",
])

const DISC_EXTENSIONS = new Set([
  "iso", "img", "vhd", "vhdx", "vmdk", "qcow2",
])

const EXECUTABLE_EXTENSIONS = new Set([
  "exe", "com", "bat", "cmd", "scr", "bin",
])

const LIBRARY_EXTENSIONS = new Set([
  "dll", "so", "dylib", "lib", "a", "o", "obj", "sys",
])

const CONFIG_EXTENSIONS = new Set([
  "ini", "cfg", "conf", "config", "toml", "properties", "env",
  "editorconfig", "reg",
])

const TEXT_EXTENSIONS = new Set([
  "txt", "text", "log", "nfo", "readme", "license",
  "go", "java", "js", "mjs", "cjs", "jsx", "ts", "tsx", "vue", "svelte",
  "css", "scss", "sass", "less", "html", "htm", "xhtml", "xml", "xsl",
  "json", "jsonc", "json5", "jsonl", "ndjson", "yaml", "yml", "sql", "py", "pyw", "rb", "php",
  "c", "h", "cc", "cpp", "cxx", "hpp", "hh", "hxx", "cs", "kt", "kts",
  "swift", "rs", "lua", "pl", "r", "scala", "groovy", "gradle", "proto",
  "graphql", "gql", "sh", "bash", "zsh", "fish", "ksh", "ps1",
])

const MIME_ICONS: Record<string, string> = {
  go: "text-x-go",
  py: "text-x-python",
  pyw: "text-x-python",
  java: "application-x-java",
  js: "application-x-javascript",
  mjs: "application-x-javascript",
  cjs: "application-x-javascript",
  jsx: "application-x-javascript",
  c: "text-x-csrc",
  h: "text-x-chdr",
  cc: "text-x-c++src",
  cpp: "text-x-c++src",
  cxx: "text-x-c++src",
  hpp: "text-x-c++hdr",
  hh: "text-x-c++hdr",
  hxx: "text-x-c++hdr",
  cs: "text-x-csharp",
  kt: "text-x-kotlin",
  kts: "text-x-kotlin",
  rs: "text-rust",
  rb: "application-x-ruby",
  erb: "application-x-ruby",
  php: "application-x-php",
  lua: "text-x-lua",
  scala: "text-x-scala",
  sass: "text-x-sass",
  scss: "text-x-sass",
  less: "text-x-sass",
  css: "text-css",
  html: "text-html",
  htm: "text-html",
  xhtml: "text-html",
  xml: "text-xml",
  xsl: "text-xml",
  json: "application-json",
  jsonc: "application-json",
  json5: "application-json",
  jsonl: "application-json",
  ndjson: "application-json",
  toml: "application-toml",
  sh: "text-x-script",
  bash: "text-x-script",
  zsh: "text-x-script",
  fish: "text-x-script",
  ksh: "text-x-script",
  ps1: "text-x-script",
  cmake: "text-x-cmake",
}

const MIME_NAME_ICONS: Record<string, string> = {
  dockerfile: "text-dockerfile",
  "cmakelists.txt": "text-x-cmake",
}

const TEXT_FILE_NAMES = new Set([
  "makefile", "license", "readme",
  "changelog", "authors", "contributing",
])

// 监听 dark/light 模式变化（ThemeProvider 通过切换 html.dark class 实现）。
export function useIsDark(): boolean {
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark")
  )

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setDark(document.documentElement.classList.contains("dark"))
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    })
    return () => observer.disconnect()
  }, [])

  return dark
}

function iconUrl(name: string, dark: boolean): string {
  return `${ICON_BASE}${name}${dark ? "_dark" : ""}.svg`
}

// 根据文件类型映射图标名（public/icons 下的基础名，不含 _dark 后缀）。
function fileIconBase(fileName: string, isDir: boolean): string {
  if (isDir) return "folder"

  const lower = fileName.toLowerCase()

  // 特殊文件优先精确匹配
  if (lower === "go.mod") return "goMod"
  if (lower === "go.sum") return "goSum"
  if (lower === "go.work") return "goWork"
  if (lower.endsWith(".schema.json")) return "jsonSchema"
  if (lower === ".gitignore") return "ignored"
  if (lower === "dockerfile") return "docker"

  const dot = lower.lastIndexOf(".")
  const ext = dot >= 0 ? lower.slice(dot + 1) : ""

  if (IMAGE_EXTENSIONS.has(ext)) return "image"
  if (FONT_EXTENSIONS.has(ext)) return "font"
  if (ARCHIVE_EXTENSIONS.has(ext)) return "archive"

  switch (ext) {
    case "go":
      return "go"
    case "java":
      return "java"
    case "js":
    case "mjs":
    case "cjs":
      return "javaScript"
    case "jsx":
      return "jsx"
    case "json":
    case "jsonc":
    case "json5":
      return "json"
    case "sql":
      return "sql"
    case "txt":
    case "text":
    case "log":
      return "text"
    case "md":
    case "markdown":
      return "markdown"
    case "css":
      return "css"
    case "html":
    case "htm":
    case "xhtml":
      return "html"
    case "yaml":
    case "yml":
      return "yaml"
    case "sh":
    case "bash":
    case "zsh":
    case "fish":
    case "ksh":
      return "shell"
    case "tsx":
      return "tsx"
    case "ts":
      return "typeScript"
    case "csv":
      return "csv"
    case "lua":
      return "lua"
    case "properties":
      return "properties"
    case "rust":
    case "rs":
      return "rust"
    case "kotlin":
    case "kt":
    case "kts":
      return "kotlin"
    case "ruby":
    case "rb":
    case "erb":
      return "ruby"
    case "http":
    case "rest":
      return "http"
    case "php":
      return "php"
    case "cpp":
    case "cc":
    case "cxx":
    case "hpp":
    case "hh":
    case "hxx":
      return "cpp"
    case "jsp":
      return "jsp"
    case "py":
    case "pyw":
      return "python"
    default:
      return "anyType"
  }
}

function fileExtension(fileName: string) {
  const lower = fileName.toLowerCase()
  const dot = lower.lastIndexOf(".")
  return dot >= 0 ? lower.slice(dot + 1) : ""
}

function imageResBucket(ext: string): string {
  if (ext === "pdf") return "pdf"
  if (ext === "md" || ext === "markdown" || ext === "mdx") return "markdown"
  if (DOC_EXTENSIONS.has(ext)) return "doc"
  if (SPREADSHEET_EXTENSIONS.has(ext)) return "xls"
  if (SLIDE_EXTENSIONS.has(ext)) return "ppt"
  if (ext === "csv" || ext === "tsv") return "csv"
  if (IMAGE_EXTENSIONS.has(ext)) return "image"
  if (FONT_EXTENSIONS.has(ext)) return "font"
  if (AUDIO_EXTENSIONS.has(ext)) return "audio"
  if (VIDEO_EXTENSIONS.has(ext)) return "video"
  if (DISC_EXTENSIONS.has(ext)) return "iso"
  if (INSTALLER_EXTENSIONS.has(ext)) return "msi"
  if (EXECUTABLE_EXTENSIONS.has(ext)) return "exe"
  if (LIBRARY_EXTENSIONS.has(ext)) return "dll"
  if (CONFIG_EXTENSIONS.has(ext)) return "ini"
  if (ARCHIVE_EXTENSIONS.has(ext)) return "archive"
  return ""
}

function fileTypeAsset(fileName: string, isDir: boolean): string {
  if (isDir) return `${IMAGE_RES_BASE}folder.png`

  const lower = fileName.toLowerCase()
  const named = MIME_NAME_ICONS[lower]
  if (named) return `${MIME_TYPES_BASE}${named}.svg`
  if (TEXT_FILE_NAMES.has(lower)) return `${IMAGE_RES_BASE}text.png`

  const ext = fileExtension(fileName)
  const bucket = imageResBucket(ext)
  if (bucket) return `${IMAGE_RES_BASE}${bucket}.png`

  const mime = MIME_ICONS[ext]
  if (mime) return `${MIME_TYPES_BASE}${mime}.svg`

  if (TEXT_EXTENSIONS.has(ext)) return `${IMAGE_RES_BASE}text.png`

  return `${IMAGE_RES_BASE}unknown.png`
}

function TreeIcon({
  name,
  dark,
  className,
}: {
  name: string
  dark: boolean
  className?: string
}) {
  const [fellBack, setFellBack] = useState(false)

  useEffect(() => {
    setFellBack(false)
  }, [name, dark])

  const src = dark && !fellBack ? iconUrl(name, true) : iconUrl(name, false)

  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={className}
      onError={() => {
        if (dark && !fellBack) setFellBack(true)
      }}
    />
  )
}

export function FileIcon({
  name,
  isDir,
  className,
}: {
  name: string
  isDir: boolean
  className?: string
}) {
  const dark = useIsDark()
  return (
    <TreeIcon
      name={fileIconBase(name, isDir)}
      dark={dark}
      className={className}
    />
  )
}

export function FolderIcon({ className }: { className?: string }) {
  const dark = useIsDark()
  return <TreeIcon name="folder" dark={dark} className={className} />
}

export function FileTypeIcon({
  name,
  isDir,
  className,
}: {
  name: string
  isDir: boolean
  className?: string
}) {
  return (
    <img
      src={fileTypeAsset(name, isDir)}
      alt=""
      draggable={false}
      className={className}
    />
  )
}

// fold=收起（当前展开），unfold=展开（当前折叠）。
export function CollapseIcon({
  open,
  className,
}: {
  open: boolean
  className?: string
}) {
  const dark = useIsDark()
  return <TreeIcon name={open ? "fold" : "unfold"} dark={dark} className={className} />
}