import assert from "node:assert/strict"
import test from "node:test"

import { applySurfaceEvent, chartSurfaceID, surfaceAnchor } from "../src/features/ai-chat/surface-blocks.ts"

const turn = (id) => ({ id, role: "assistant", status: "done", content: "", blocks: [] })
const eventID = (id) => `a2ui-surface-${id}`
const create = (id) => ({ version: "1.0", createSurface: { surfaceId: id } })
const chart = (id, title) => ({
  version: "1.0",
  updateComponents: { surfaceId: id, components: [{ id: "root", component: "PieChart", title, data: [] }] },
})
const remove = (id) => ({ version: "1.0", deleteSurface: { surfaceId: id } })

test("a later reply updates the original chart without remounting it", () => {
  const initial = [create("disk"), chart("disk", "磁盘占用")]
  let turns = applySurfaceEvent([turn("first")], "first", eventID("disk"), initial, "snapshot")
  turns = [...turns, turn("second"), turn("third")]
  const update = [...structuredClone(initial), chart("disk", "当前磁盘占用")]
  turns = applySurfaceEvent(turns, "third", eventID("disk"), update, "snapshot")
  assert.deepEqual(turns[0].blocks[0].messages, update)
  assert.equal(turns[0].blocks[0].revision, 0)
  assert.deepEqual(turns[2].blocks, [])
  const anchor = surfaceAnchor("first", eventID("disk"))
  assert.deepEqual(turns[2].earlierSurfaceChanges, [{ anchor, label: "当前磁盘占用", kind: "updated" }])

  const delta = chart("disk", "最新磁盘占用")
  turns = applySurfaceEvent(turns, "third", eventID("disk"), [delta], "delta")
  assert.equal(turns[0].blocks[0].messages.at(-1), delta)
  assert.equal(turns[0].blocks[0].revision, 0)
  assert.equal(chartSurfaceID(turns[0].blocks[0].messages), "disk")
  assert.deepEqual(turns[2].earlierSurfaceChanges, [{ anchor, label: "最新磁盘占用", kind: "updated" }])
})

test("a replacement replays from scratch and a separate surface belongs to the new reply", () => {
  const initial = [create("disk"), chart("disk", "旧磁盘占用")]
  let turns = applySurfaceEvent([turn("first"), turn("second")], "first", eventID("disk"), initial, "snapshot")
  assert.equal(applySurfaceEvent(turns, "second", eventID("disk"), structuredClone(initial), "snapshot"), turns)
  turns = applySurfaceEvent(turns, "second", eventID("disk"), [create("disk"), chart("disk", "新磁盘占用")], "snapshot")
  assert.equal(turns[0].blocks[0].revision, 1)
  turns = applySurfaceEvent(turns, "second", eventID("memory"), [create("memory"), chart("memory", "内存占用")], "snapshot")
  assert.equal(turns[0].blocks.length, 1)
  assert.equal(turns[1].blocks[0].id, eventID("memory"))
})

test("delete removes the historical chart for both snapshot and delta", () => {
  const initial = [create("disk"), chart("disk", "磁盘占用")]
  const turns = applySurfaceEvent([turn("first"), turn("second")], "first", eventID("disk"), initial, "snapshot")
  for (const mode of ["snapshot", "delta"]) {
    const ops = mode === "snapshot" ? [...initial, remove("disk")] : [remove("disk")]
    const next = applySurfaceEvent(turns, "second", eventID("disk"), ops, mode)
    assert.deepEqual(next[0].blocks, [])
    assert.deepEqual(next[1].blocks, [])
    assert.deepEqual(next[1].earlierSurfaceChanges, [{
      anchor: surfaceAnchor("first", eventID("disk")), label: "磁盘占用", kind: "removed",
    }])
  }
  assert.equal(applySurfaceEvent(turns, "second", eventID("unknown"), [chart("unknown", "缺少快照")], "delta"), turns)
})

test("multiple changes retain separate targets and a deletion supersedes an update", () => {
  let turns = [turn("first"), turn("second")]
  for (const id of ["disk", "memory"]) {
    turns = applySurfaceEvent(turns, "first", eventID(id), [create(id), chart(id, id)], "snapshot")
    turns = applySurfaceEvent(turns, "second", eventID(id), [chart(id, `${id} updated`)], "delta")
  }
  turns = applySurfaceEvent(turns, "second", eventID("disk"), [remove("disk")], "delta")
  assert.deepEqual(turns[1].earlierSurfaceChanges, [
    { anchor: surfaceAnchor("first", eventID("memory")), label: "memory updated", kind: "updated" },
    { anchor: surfaceAnchor("first", eventID("disk")), label: "disk updated", kind: "removed" },
  ])
})
