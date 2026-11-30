package restapi

import (
	"github.com/vela-ssoc/ssoc-common-mb/eventsource"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/service"
	"github.com/vela-ssoc/ssoc-manager/appv3/shipx"
	"github.com/xgfone/ship/v5"
)

type AIChat struct {
	svc *service.AIChat
}

func NewAIChat(svc *service.AIChat) *AIChat {
	return &AIChat{svc: svc}
}

func (ac *AIChat) RegisterHTTP(g shipx.RouteGroup) error {
	g.ExposeV3.Group.Route("/sse/ai-chat/run").POST(ac.run)
	return nil
}

func (ac *AIChat) run(c *ship.Context) error {
	var input request.AIChatRunAgentInput
	if err := c.Bind(&input); err != nil {
		return err
	}
	ctx := c.Request().Context()
	sse := eventsource.Accept(c.Response(), c.Request())
	if sse == nil {
		return ship.ErrUnsupportedMediaType
	}
	defer sse.Close()

	btf := einox.NewBaseToolFactory(c.Validator)

	return ac.svc.Run(ctx, input, sse, btf)
}
