package migration

import (
	"context"
	"log/slog"

	modelv1 "github.com/vela-ssoc/ssoc-common-mb/dal/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
)

type Certificate struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewCertificate(pdb polydb.Sourcer, log *slog.Logger) *Certificate {
	return &Certificate{
		pdb: pdb,
		log: log,
	}
}

func (crt *Certificate) Exec(ctx context.Context) error {
	//tbl := crt.pdb.RDB().Certificate
	//dao := tbl.WithContext(ctx)
	//crts, err := dao.Find()
	//if err != nil {
	//	return err
	//}
	//
	//for _, c := range crts {
	//
	//}

	return nil

	//mdb := brk.pdb.MDB()
	//coll := mdb.Broker()
	//cnt, err := coll.CountDocuments(ctx, bson.D{})
	//if err != nil {
	//	brk.log.Error("[broker] 查询新表出错", "err", err)
	//	return err
	//} else if cnt != 0 {
	//	brk.log.Info("[broker] 数据无需再次迁移")
	//	return nil
	//}
	//
	//rdb := brk.pdb.RDB()
	//tbl := rdb.Broker
	//dao := tbl.WithContext(ctx)
	//
	//olds, err := dao.Find()
	//if err != nil || len(olds) == 0 {
	//	return err
	//}
	//
	//brks := make([]*model.Broker, 0, len(olds))
	//for _, old := range olds {
	//	dat := brk.convertBroker(old)
	//	brks = append(brks, dat)
	//}
	//
	//for i, b := range olds {
	//	before, _, found := strings.Cut(b.Servername, ".")
	//	if found {
	//		brks[i].Slug = before
	//	} else {
	//		brks[i].Slug = strconv.FormatInt(b.ID, 32)
	//	}
	//}
	//_, err = coll.InsertMany(ctx, brks)
	//
	//return err
}

func (crt *Certificate) parse(c *modelv1.Certificate) (*model.Certificate, error) {
	return nil, nil
}
