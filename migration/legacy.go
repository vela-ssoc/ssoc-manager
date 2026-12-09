package migration

import (
	"context"
	"encoding/binary"

	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// legacyObjectID 由旧库的自增 ID 确定性地生成 ObjectID：
// 高 4 字节补零，低 8 字节存旧 ID（大端）。
// 这样迁移后无需在文档里保留 idv1，也无需持久化 idv1 → _id 映射表，
// 并且重复执行迁移得到的结果一致。
func legacyObjectID(idv1 int64) bson.ObjectID {
	var oid bson.ObjectID
	binary.BigEndian.PutUint64(oid[4:], uint64(idv1))

	return oid
}

// loadAgentIDs 加载 agent 的 idv1 → _id 映射，用于解析私有脚本的所属节点。
func loadAgentIDs(ctx context.Context, pdb polydb.Sourcer) (map[int64]bson.ObjectID, error) {
	coll := pdb.MDB().Agent()
	dats, err := coll.Find(ctx, bson.D{}, options.Find().SetProjection(bson.M{"idv1": 1}))
	if err != nil {
		return nil, err
	}

	ret := make(map[int64]bson.ObjectID, len(dats))
	for _, dat := range dats {
		ret[dat.IDV1] = dat.ID
	}

	return ret, nil
}

// loadOperators 加载 user 的 idv1 → Operator 映射。
func loadOperators(ctx context.Context, pdb polydb.Sourcer) (map[int64]model.Operator, error) {
	coll := pdb.MDB().User()
	dats, err := coll.Find(ctx, bson.D{}, options.Find().SetProjection(bson.M{
		"idv1": 1, "company": 1, "username": 1, "nickname": 1,
	}))
	if err != nil {
		return nil, err
	}

	ret := make(map[int64]model.Operator, len(dats))
	for _, dat := range dats {
		ret[dat.IDV1] = model.Operator{
			ID:       dat.ID,
			Company:  dat.Company,
			Username: dat.Username,
			Nickname: dat.Nickname,
		}
	}

	return ret, nil
}

// loadScriptIDs 加载已迁移脚本的 _id 集合，用于过滤下发里的悬空引用。
func loadScriptIDs(ctx context.Context, pdb polydb.Sourcer) (map[bson.ObjectID]struct{}, error) {
	coll := pdb.MDB().AgentServiceScript()
	dats, err := coll.Find(ctx, bson.D{}, options.Find().SetProjection(bson.M{"_id": 1}))
	if err != nil {
		return nil, err
	}

	ret := make(map[bson.ObjectID]struct{}, len(dats))
	for _, dat := range dats {
		ret[dat.ID] = struct{}{}
	}

	return ret, nil
}
