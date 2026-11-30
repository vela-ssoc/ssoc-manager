export interface AIChatSkillOperator {
  id: string
  company: string
  username: string
  nickname: string
}

export interface AIChatSkillFrontMatter {
  name: string
  description: string
}

export interface AIChatSkill {
  id: string
  enabled: boolean
  front_matter: AIChatSkillFrontMatter
  content: string
  created_by?: AIChatSkillOperator
  updated_by?: AIChatSkillOperator
  created_at?: string
  updated_at?: string
}

export interface AIChatSkillList {
  records: AIChatSkill[]
}

export interface AIChatSkillPayload {
  enabled: boolean
  content: string
}