package migration

import (
	"context"
	"log/slog"
	"time"

	model2 "github.com/vela-ssoc/ssoc-common-mb/dal/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/model"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"go.mongodb.org/mongo-driver/v2/bson"
)

type User struct {
	pdb polydb.Sourcer
	log *slog.Logger
}

func NewUser(pdb polydb.Sourcer, log *slog.Logger) *User {
	return &User{
		pdb: pdb,
		log: log,
	}
}

func (u *User) Exec(ctx context.Context) error {
	mdb := u.pdb.MDB()
	coll := mdb.User()
	cnt, err := coll.CountDocuments(ctx, bson.D{})
	if err != nil {
		u.log.Error("[user] 查询新表出错", "err", err)
		return err
	} else if cnt != 0 {
		u.log.Info("[user] 数据已迁移，检查 idv1 回填")
		return u.backfill(ctx)
	}

	rdb := u.pdb.RDB()
	tbl := rdb.User
	dao := tbl.WithContext(ctx)

	users, err := dao.Find()
	if err != nil || len(users) == 0 {
		return err
	}

	now := time.Now()
	news := make([]*model.User, 0, len(users))
	for _, usr := range users {
		company := "group"
		if len(usr.Username) == 5 {
			company = "security"
		}

		mod := &model.User{
			IDV1:     usr.ID,
			Username: usr.Username,
			Nickname: usr.Nickname,
			Company:  company,
			Enabled:  usr.Enable,
			OAuth:    usr.Domain == model2.UdOA,
			Password: model.UserPassword{
				Secret:    usr.Password,
				ChangedAt: now,
			},
			Session: model.UserSession{
				Token:    usr.Token,
				IssuedAt: usr.IssueAt.Time,
				LastedAt: usr.SessionAt.Time,
			},
			TOTP: model.UserTOTP{
				Secret:     usr.TotpSecret,
				Verified:   usr.TotpBind,
				VerifiedAt: now,
			},
			CreatedAt: now,
			UpdatedAt: now,
		}
		news = append(news, mod)
	}
	_, err = coll.InsertMany(ctx, news)

	return err
}

// backfill 为已经迁移过、但 idv1 为 0 的用户补写旧库 ID。
// 早期迁移漏掉了 IDV1，这里按 username 反查旧库补齐；同名用户无法判定时跳过并记录。
func (u *User) backfill(ctx context.Context) error {
	tbl := u.pdb.RDB().User
	olds, err := tbl.WithContext(ctx).Find()
	if err != nil || len(olds) == 0 {
		return err
	}

	index := make(map[string][]int64, len(olds))
	for _, old := range olds {
		index[old.Username] = append(index[old.Username], old.ID)
	}

	coll := u.pdb.MDB().User()
	dats, err := coll.Find(ctx, bson.M{"idv1": 0})
	if err != nil {
		u.log.Error("[user] 查询待回填数据出错", "err", err)
		return err
	}

	var fixed, skipped int
	for _, dat := range dats {
		ids := index[dat.Username]
		if len(ids) != 1 {
			skipped++
			u.log.Warn("[user] 无法确定 idv1，已跳过", "username", dat.Username, "candidates", ids)
			continue
		}
		update := bson.M{"$set": bson.M{"idv1": ids[0]}}
		if _, err = coll.UpdateByID(ctx, dat.ID, update); err != nil {
			u.log.Error("[user] 回填 idv1 出错", "err", err, "username", dat.Username)
			return err
		}
		fixed++
	}

	if fixed != 0 || skipped != 0 {
		u.log.Info("[user] idv1 回填完成", "fixed", fixed, "skipped", skipped)
	}

	return nil
}
