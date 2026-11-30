package agtool

import (
	"context"
	"time"

	"github.com/cloudwego/eino/components/tool"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/polydb"
	"github.com/vela-ssoc/ssoc-common-mb/datalayer/repository"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"github.com/vela-ssoc/ssoc-manager/errcode"
	"go.mongodb.org/mongo-driver/v2/mongo"
)

type MongoOptions struct {
	Models  []repository.CollectionInfer
	Timeout time.Duration
}

type Mongo struct {
	db      *mongo.Database
	timeout time.Duration
	colls   map[string]CollectionInfo
}

func NewMongo(pdb polydb.Sourcer, opts MongoOptions) *Mongo {
	colls := make(map[string]CollectionInfo, len(opts.Models))
	for _, mod := range opts.Models {
		name, desc := mod.CollectionInfo()
		colls[name] = CollectionInfo{Collection: name, Description: desc}
	}

	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 10 * time.Second
	}
	return &Mongo{db: pdb.MDB().Database(), timeout: timeout, colls: colls}
}

func (mgo *Mongo) NewEinoTool(_ context.Context, btf einox.BaseToolFactory, _ einox.Session) ([]tool.BaseTool, error) {
	tb := btf.Builder()
	{
		const name = "mongo_list_collections"
		const desc = "列出当前工具可查询的 MongoDB 集合及说明。" +
			"不确定数据源时先查询；未列出对应来源时，不要猜测集合或把没有数据源当成零值。"
		tb.Add(name, desc, mgo.collections)
	}

	{
		const name = "mongo_find"
		const desc = "按条件查询多个 MongoDB 文档，只读。\n\n" +
			"适用：探针、中继、资产或连接记录明细。用 projection 指定必要的非敏感字段；样本条数不是总数。\n" +
			"规则：collection 必须在允许列表中；filter 使用标准 MongoDB 查询操作符（如 $eq、$gt、$in、$regex、$exists）；limit 必填，范围 1~200。\n" +
			"过滤里的日期直接用 ISO 字符串，不要写 $date；需要按天聚合时改用 mongo_aggregate。" +
			retryNote
		tb.Add(name, desc, mgo.find)
	}

	{
		const name = "mongo_find_one"
		const desc = "按条件查询单个 MongoDB 文档，只读。\n\n" +
			"适用：按 _id、hostname、slug、machine_id 等唯一键查详情；想取最新一条时配合 sort。\n" +
			"不适用：需要多条用 mongo_find；统计数量用 mongo_count_documents。\n\n" +
			"规则：\n" +
			"1. collection 必须在允许访问的集合列表中。\n" +
			"2. filter 使用标准 MongoDB 查询语法。\n" +
			"3. 用 projection 指定必要的非敏感字段；found=false 表示未找到记录，不代表对象离线。" +
			retryNote
		tb.Add(name, desc, mgo.findOne)
	}

	{
		const name = "mongo_distinct"
		const desc = "查询某个字段的去重值，只读。\n\n" +
			"适用：状态、版本、机房、中继节点等枚举值。\n" +
			"field 支持点号路径，例如 broker.slug。" +
			retryNote
		tb.Add(name, desc, mgo.distinct)
	}

	{
		const name = "mongo_count_documents"
		const desc = "统计匹配的 MongoDB 文档数量，只读，不返回文档内容。\n\n" +
			"确认一条文档代表一个对象还是一次活动；连接记录条数不等于在线节点数。计算比例时，分子和分母使用一致的范围。" +
			retryNote
		tb.Add(name, desc, mgo.countDocuments)
	}

	{
		const name = "mongo_aggregate"
		const desc = "执行只读 MongoDB 聚合管道。\n\n" +
			"适用：分组、趋势、排名和分布。先限定对象和时间范围，按业务口径排序并限制结果规模；只返回必要字段。\n" +
			"规则：\n" +
			"1. pipeline 每项只能有一个 $ 开头的阶段键，允许 $match、$group、$sort、$limit、$skip、$project、$addFields、$set、$unset、$count、$facet、$bucket、$bucketAuto、$sortByCount、$sample、$unwind、$replaceRoot、$replaceWith、$lookup、$redact。\n" +
			"2. 系统会自动补 $limit 200，并把更大的 $limit 收敛到 200；不需要自己算返回条数。\n" +
			"3. 日期不要写 $date 之类不存在的表达式：格式化用 $dateToString，按天/小时截断用 $dateTrunc，当前时间用变量 $$NOW，转日期用 $toDate。\n" +
			"4. 聚合表达式不能直接写在 $match 的普通条件里，必须包进 $expr，例如 {\"$expr\": {\"$gte\": [\"$disconnected_at\", {\"$dateSubtract\": {\"startDate\": \"$$NOW\", \"unit\": \"day\", \"amount\": 7}}]}}。\n" +
			"5. $out、$merge、$graphLookup、$unionWith、$where、$function、$accumulator 一律禁止。\n" +
			"6. 时间字段按 UTC 存储，用户说「最近 7 天」要先换算成绝对时间，或用 $$NOW 配合 $dateSubtract。" +
			retryNote
		tb.Add(name, desc, mgo.aggregate)
	}

	return tb.Build()
}

// retryNote 说明校验失败时的返回形式：
// 参数错误不中断整轮对话，而是放在 error 字段里让模型自行修正。
const retryNote = "\n\n参数校验失败、filter/pipeline 写错或查询执行报错时，本轮对话不会中断：" +
	"结果里的 error 字段会说明原因和替代写法。按提示修正后重试一次，不要原样重复提交；" +
	"连续两次失败就改用更简单的查询或直接向用户说明。"

func (mgo *Mongo) collection(name string) (*mongo.Collection, error) {
	if _, ok := mgo.colls[name]; !ok {
		return nil, errcode.FmtDisallowedCollection.Fmt(name)
	}
	return mgo.db.Collection(name), nil
}
