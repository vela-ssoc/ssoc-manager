package request

import "github.com/vela-ssoc/ssoc-common-mb/datalayer/model"

type AIChatModelUpsert struct {
	AIChatModelEndpoint
	Enabled     bool                     `json:"enabled"`                              // 是否启用
	Models      model.AIChatModelEntries `json:"models"      validate:"lte=1000,dive"` // 允许使用的模型
	Instruction string                   `json:"instruction" validate:"lte=10000"`     // 默认系统提示词
}

type AIChatModelEndpoint struct {
	BaseURL string `json:"base_url" validate:"required,http_url"` // BaseURL
	APIKey  string `json:"api_key"  validate:"required"`          // APIKey
}
