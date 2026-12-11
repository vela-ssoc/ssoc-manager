import { UnkernelDesktop } from "@/features/unkernel/desktop"

export function UnkernelPage() {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <UnkernelDesktop />
    </div>
  )
}