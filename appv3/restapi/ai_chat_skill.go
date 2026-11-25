package restapi

import (
	"net/http"

	"github.com/vela-ssoc/ssoc-manager/app/session"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/response"
	"github.com/vela-ssoc/ssoc-manager/appv3/service"
	"github.com/vela-ssoc/ssoc-manager/appv3/shipx"
	"github.com/xgfone/ship/v5"
)

type AIChatSkill struct {
	svc *service.AIChatSkill
}

func NewAIChatSkill(svc *service.AIChatSkill) *AIChatSkill {
	return &AIChatSkill{
		svc: svc,
	}
}

func (acs *AIChatSkill) RegisterHTTP(g shipx.RouteGroup) error {
	g.ExposeV3.Group.Route("/ai-chat-skills").GET(acs.list) // 获取 SKILL 列表
	g.ExposeV3.Group.Route("/ai-chat-skill").
		POST(acs.create).  // 新增 SKILL
		PUT(acs.update).   // 修改 SKILL
		DELETE(acs.delete) // 删除 SKILL

	return nil
}

func (acs *AIChatSkill) list(c *ship.Context) error {
	ctx := c.Request().Context()
	dat, err := acs.svc.List(ctx)
	if err != nil {
		return err
	}
	ret := response.NewRecords(dat)

	return c.JSON(http.StatusOK, ret)
}

func (acs *AIChatSkill) create(c *ship.Context) error {
	var param request.AIChatSkillCreate
	if err := c.Bind(&param); err != nil {
		return err
	}
	ctx := c.Request().Context()
	op := session.Cast(c.Any).Operator()

	return acs.svc.Create(ctx, param, op)
}

func (acs *AIChatSkill) update(c *ship.Context) error {
	var param request.AIChatSkillUpdate
	if err := c.Bind(&param); err != nil {
		return err
	}
	ctx := c.Request().Context()
	op := session.Cast(c.Any).Operator()

	return acs.svc.Update(ctx, param, op)
}

func (acs *AIChatSkill) delete(c *ship.Context) error {
	var param request.ObjectID
	if err := c.BindQuery(&param); err != nil {
		return err
	}
	ctx := c.Request().Context()

	return acs.svc.Delete(ctx, param.OID())
}
