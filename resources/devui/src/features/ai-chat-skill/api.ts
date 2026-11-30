import { http } from "@/lib/http"

import type { AIChatSkillList, AIChatSkillPayload } from "./types"

export const aiChatSkillApi = {
  list() {
    return http.get<AIChatSkillList>("/ai-chat-skills")
  },

  create(data: AIChatSkillPayload) {
    return http.post<unknown>("/ai-chat-skill", data)
  },

  update(id: string, data: AIChatSkillPayload) {
    return http.put<unknown>("/ai-chat-skill", { id, ...data })
  },

  remove(id: string) {
    return http.delete<unknown>("/ai-chat-skill", { id })
  },
}