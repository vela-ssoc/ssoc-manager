package migration

import (
	"context"
	"log/slog"
	"time"

	modelv1 "github.com/vela-ssoc/ssoc-common-mb/dal/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
)

type AgentServiceScriptDeployment struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewAgentServiceScriptDeployment(pdb polydb.Sourcer, log *slog.Logger) *AgentServiceScriptDeployment {
	return &AgentServiceScriptDeployment{
		pdb: pdb,
		log: log,
	}
}

func (mig *AgentServiceScriptDeployment) Exec(ctx context.Context) error {
	mdb := mig.pdb.MDB()
	coll := mdb.AgentServiceScriptDeployment()
	cnt, err := coll.CountDocuments(ctx, bson.D{})
	if err != nil {
		mig.log.Error("[agent_service_script_deployment] 查询新表出错", "err", err)
		return err
	} else if cnt != 0 {
		mig.log.Info("[agent_service_script_deployment] 数据无需再次迁移")
		return nil
	}

	operators, err := loadOperators(ctx, mig.pdb)
	if err != nil {
		mig.log.Error("[agent_service_script_deployment] 查询用户映射出错", "err", err)
		return err
	}
	scripts, err := loadScriptIDs(ctx, mig.pdb)
	if err != nil {
		mig.log.Error("[agent_service_script_deployment] 查询脚本映射出错", "err", err)
		return err
	}

	tbl := mig.pdb.RDB().Effect
	dao := tbl.WithContext(ctx)

	// 旧表一次发布是 tags × scripts 行，这里按 submit_id 聚合成一个文档。
	aggs := make(map[int64]*deploymentAgg, 16)
	var lastID int64
	for {
		rows, err := dao.Where(tbl.ID.Gt(lastID)).Order(tbl.ID).Limit(500).Find()
		if err != nil {
			mig.log.Error("[agent_service_script_deployment] 扫描旧数据出错", "err", err)
			return err
		}

		size := len(rows)
		if size == 0 {
			break
		}
		lastID = rows[size-1].ID

		for _, row := range rows {
			agg := aggs[row.SubmitID]
			if agg == nil {
				agg = newDeploymentAgg(row)
				aggs[row.SubmitID] = agg
			}
			agg.append(row, scripts)
		}
	}

	dats := make([]*model.AgentServiceScriptDeployment, 0, len(aggs))
	var skipped int
	for _, agg := range aggs {
		dat := agg.convert(operators)
		if dat == nil {
			skipped++
			continue
		}
		dats = append(dats, dat)
	}

	if len(dats) != 0 {
		if _, err = coll.InsertMany(ctx, dats); err != nil {
			mig.log.Error("[agent_service_script_deployment] 保存新数据出错", "err", err)
			return err
		}
	}

	mig.log.Info("[agent_service_script_deployment] 迁移完成",
		"total", len(aggs), "skipped", skipped)

	return nil
}

type deploymentAgg struct {
	idv1      int64
	name      string
	enabled   bool
	version   int64
	createdID int64
	updatedID int64
	createdAt time.Time
	updatedAt time.Time

	tags      []string
	tagSet    map[string]struct{}
	scripts   []bson.ObjectID
	scriptSet map[bson.ObjectID]struct{}
	missing   int
}

func newDeploymentAgg(row *modelv1.Effect) *deploymentAgg {
	return &deploymentAgg{
		idv1:      row.SubmitID,
		name:      row.Name,
		enabled:   row.Enable,
		version:   row.Version,
		createdID: row.CreatedID,
		updatedID: row.UpdatedID,
		createdAt: row.CreatedAt,
		updatedAt: row.UpdatedAt,
		tags:      make([]string, 0, 8),
		tagSet:    make(map[string]struct{}, 8),
		scripts:   make([]bson.ObjectID, 0, 8),
		scriptSet: make(map[bson.ObjectID]struct{}, 8),
	}
}

func (agg *deploymentAgg) append(row *modelv1.Effect, exists map[bson.ObjectID]struct{}) {
	if _, ok := agg.tagSet[row.Tag]; !ok {
		agg.tagSet[row.Tag] = struct{}{}
		agg.tags = append(agg.tags, row.Tag)
	}

	oid := legacyObjectID(row.EffectID)
	if _, ok := agg.scriptSet[oid]; ok {
		return
	}
	if _, ok := exists[oid]; !ok {
		agg.missing++
		return
	}
	agg.scriptSet[oid] = struct{}{}
	agg.scripts = append(agg.scripts, oid)

	if row.CreatedAt.Before(agg.createdAt) {
		agg.createdAt = row.CreatedAt
	}
	if row.UpdatedAt.After(agg.updatedAt) {
		agg.updatedAt = row.UpdatedAt
	}
}

func (agg *deploymentAgg) convert(operators map[int64]model.Operator) *model.AgentServiceScriptDeployment {
	if len(agg.scripts) == 0 {
		return nil
	}

	return &model.AgentServiceScriptDeployment{
		IDV1:      agg.idv1,
		Name:      agg.name,
		Tags:      agg.tags,
		Scripts:   agg.scripts,
		Enabled:   agg.enabled,
		Revision:  agg.version + 1,
		CreatedBy: operators[agg.createdID],
		UpdatedBy: operators[agg.updatedID],
		CreatedAt: agg.createdAt,
		UpdatedAt: agg.updatedAt,
	}
}
