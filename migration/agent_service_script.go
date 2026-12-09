package migration

import (
	"context"
	"log/slog"
	"strings"
	"unicode/utf8"

	modelv1 "github.com/vela-ssoc/ssoc-common-mb/dal/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
)

type AgentServiceScript struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewAgentServiceScript(pdb polydb.Sourcer, log *slog.Logger) *AgentServiceScript {
	return &AgentServiceScript{
		pdb: pdb,
		log: log,
	}
}

func (mig *AgentServiceScript) Exec(ctx context.Context) error {
	mdb := mig.pdb.MDB()
	coll := mdb.AgentServiceScript()
	cnt, err := coll.CountDocuments(ctx, bson.D{})
	if err != nil {
		mig.log.Error("[agent_service_script] 查询新表出错", "err", err)
		return err
	} else if cnt != 0 {
		mig.log.Info("[agent_service_script] 数据无需再次迁移")
		return nil
	}

	agents, err := loadAgentIDs(ctx, mig.pdb)
	if err != nil {
		mig.log.Error("[agent_service_script] 查询节点映射出错", "err", err)
		return err
	}
	operators, err := loadOperators(ctx, mig.pdb)
	if err != nil {
		mig.log.Error("[agent_service_script] 查询用户映射出错", "err", err)
		return err
	}

	tbl := mig.pdb.RDB().Substance
	dao := tbl.WithContext(ctx)

	var lastID int64
	var skipped int
	for {
		subs, err := dao.Where(tbl.ID.Gt(lastID)).Order(tbl.ID).Limit(500).Find()
		if err != nil {
			mig.log.Error("[agent_service_script] 扫描旧数据出错", "err", err)
			return err
		}

		size := len(subs)
		if size == 0 {
			break
		}
		lastID = subs[size-1].ID

		dats := make([]*model.AgentServiceScript, 0, size)
		for _, sub := range subs {
			dat := mig.convert(sub, agents, operators)
			if dat == nil {
				skipped++
				continue
			}
			dats = append(dats, dat)
		}

		if len(dats) == 0 {
			continue
		}
		if _, err = coll.InsertMany(ctx, dats); err != nil {
			mig.log.Error("[agent_service_script] 保存新数据出错", "err", err)
			return err
		}
	}

	mig.log.Info("[agent_service_script] 迁移完成", "skipped", skipped)

	return nil
}

func (mig *AgentServiceScript) convert(
	sub *modelv1.Substance,
	agents map[int64]bson.ObjectID,
	operators map[int64]model.Operator,
) *model.AgentServiceScript {
	name := strings.TrimSpace(sub.Name)
	if name == "" {
		mig.log.Error("[agent_service_script] 脚本名字为空，已跳过", "id", sub.ID)
		return nil
	}
	if !utf8.Valid(sub.Chunk) {
		mig.log.Error("[agent_service_script] 脚本内容不是合法 UTF-8，已跳过", "id", sub.ID, "name", name)
		return nil
	}

	// 零值表示公有；非零表示私有，值为所属 agent 的 _id。
	var scope bson.ObjectID
	if mid := sub.MinionID; mid != 0 {
		oid, ok := agents[mid]
		if !ok {
			mig.log.Error("[agent_service_script] 私有脚本的节点不存在，已跳过",
				"id", sub.ID, "name", name, "minion_id", mid)
			return nil
		}
		scope = oid
	}

	checksum := model.HashBytes(sub.Chunk)
	if want := sub.Hash; want != "" && !strings.EqualFold(want, checksum.MD5) {
		mig.log.Warn("[agent_service_script] 旧 hash 与重算 MD5 不一致",
			"id", sub.ID, "name", name, "old", want, "new", checksum.MD5)
	}

	return &model.AgentServiceScript{
		ID:          legacyObjectID(sub.ID),
		Name:        name,
		Content:     string(sub.Chunk),
		Description: sub.Desc,
		Checksum:    checksum,
		Scope:       scope,
		Revision:    sub.Version + 1,
		CreatedBy:   operators[sub.CreatedID],
		UpdatedBy:   operators[sub.UpdatedID],
		CreatedAt:   sub.CreatedAt,
		UpdatedAt:   sub.UpdatedAt,
	}
}
