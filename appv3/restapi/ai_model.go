package restapi

import (
	"net/http"

	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/response"
	"github.com/vela-ssoc/ssoc-manager/appv3/service"
	"github.com/vela-ssoc/ssoc-manager/appv3/shipx"
	"github.com/xgfone/ship/v5"
)

type AIModel struct {
	svc *service.AIModel
}

func NewAIModel(svc *service.AIModel) *AIModel {
	return &AIModel{
		svc: svc,
	}
}

func (am *AIModel) RegisterHTTP(g shipx.RouteGroup) error {
	g.ExposeV3.Group.Route("/ai-models").GET(am.page) // 查看大模型信息列表
	g.ExposeV3.Group.Route("/ai-model").GET(am.get)   // 通过模型名获取模型信息

	return nil
}

func (am *AIModel) page(c *ship.Context) error {
	var param request.PageSizeKeyword
	if err := c.BindQuery(&param); err != nil {
		return err
	}
	ctx := c.Request().Context()
	ret, err := am.svc.Page(ctx, param)
	if err != nil {
		return err
	}

	return c.JSON(http.StatusOK, ret)
}

func (am *AIModel) get(c *ship.Context) error {
	req := new(request.Names)
	if err := c.BindQuery(req); err != nil {
		return err
	}
	ctx := c.Request().Context()
	dats, err := am.svc.Get(ctx, req.Name)
	if err != nil {
		return err
	}
	ret := response.NewRecords(dats)

	return c.JSON(http.StatusOK, ret)
}
