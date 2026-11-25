package request

type AIChatSkillCreate struct {
	Enabled bool   `json:"enabled"`
	Content string `json:"content" validate:"required,lte=100000"`
}

type AIChatSkillUpdate struct {
	ObjectID
	AIChatSkillCreate
}
