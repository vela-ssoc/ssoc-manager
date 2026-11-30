package agtool

import (
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"go.mongodb.org/mongo-driver/v2/bson"
)

// 聚合管道的成本上限。超出时直接报错或收敛到上限，
// 避免模型写出的宽范围管道把整库读进内存。
const (
	maxPipelineStages = 20
	maxAggregateDocs  = 200
	maxSkipDocuments  = 10000
	maxLookupStages   = 2
	maxSampleDocs     = 200
)

// allowedStages 是允许出现在聚合管道里的阶段。
// 只放只读阶段，写阶段和系统信息阶段一律不开放。
var allowedStages = map[string]struct{}{
	"$match":       {},
	"$group":       {},
	"$sort":        {},
	"$limit":       {},
	"$skip":        {},
	"$project":     {},
	"$unset":       {},
	"$addFields":   {},
	"$set":         {},
	"$count":       {},
	"$facet":       {},
	"$bucket":      {},
	"$bucketAuto":  {},
	"$sortByCount": {},
	"$sample":      {},
	"$unwind":      {},
	"$replaceRoot": {},
	"$replaceWith": {},
	"$lookup":      {},
	"$redact":      {},
}

// blockedStages 给出明确原因，比「未知阶段」更好修。
var blockedStages = map[string]string{
	"$out":               "会写入新集合，只读环境禁止",
	"$merge":             "会写入目标集合，只读环境禁止",
	"$graphLookup":       "递归查询成本不可控，请改用多次 $match + $lookup",
	"$unionWith":         "会把其它集合整体并入，成本不可控",
	"$documents":         "不支持内联文档集合",
	"$collStats":         "系统统计阶段未开放",
	"$indexStats":        "系统统计阶段未开放",
	"$planCacheStats":    "系统统计阶段未开放",
	"$currentOp":         "系统运维阶段未开放",
	"$listSessions":      "系统运维阶段未开放",
	"$listLocalSessions": "系统运维阶段未开放",
	"$search":            "Atlas Search 阶段未开放",
	"$vectorSearch":      "向量检索阶段未开放",
}

// queryOperators 是查询条件里允许出现的操作符。
var queryOperators = map[string]struct{}{
	"$eq": {}, "$ne": {}, "$gt": {}, "$gte": {}, "$lt": {}, "$lte": {},
	"$in": {}, "$nin": {}, "$exists": {}, "$type": {}, "$size": {}, "$all": {},
	"$elemMatch": {}, "$regex": {}, "$options": {}, "$mod": {}, "$not": {},
	"$and": {}, "$or": {}, "$nor": {}, "$expr": {}, "$text": {}, "$comment": {},
	"$jsonSchema": {}, "$near": {}, "$nearSphere": {}, "$geoWithin": {},
	"$geoIntersects": {}, "$geometry": {}, "$box": {}, "$center": {},
	"$centerSphere": {}, "$polygon": {}, "$maxDistance": {}, "$minDistance": {},
	"$bitsAllSet": {}, "$bitsAnySet": {}, "$bitsAllClear": {}, "$bitsAnyClear": {},
}

// expressionOperators 是聚合表达式里允许出现的操作符。
var expressionOperators = map[string]struct{}{
	// 算术
	"$add": {}, "$subtract": {}, "$multiply": {}, "$divide": {}, "$mod": {},
	"$abs": {}, "$ceil": {}, "$floor": {}, "$round": {}, "$trunc": {},
	"$pow": {}, "$sqrt": {}, "$exp": {}, "$ln": {}, "$log": {}, "$log10": {},
	// 数组
	"$arrayElemAt": {}, "$arrayToObject": {}, "$concatArrays": {}, "$filter": {},
	"$first": {}, "$last": {}, "$indexOfArray": {}, "$isArray": {}, "$map": {},
	"$range": {}, "$reduce": {}, "$reverseArray": {}, "$slice": {}, "$zip": {},
	"$setUnion": {}, "$setIntersection": {}, "$setDifference": {},
	"$setIsSubset": {}, "$anyElementTrue": {}, "$allElementsTrue": {},
	// 布尔与比较
	"$and": {}, "$or": {}, "$not": {}, "$cmp": {}, "$eq": {}, "$gt": {},
	"$gte": {}, "$lt": {}, "$lte": {}, "$ne": {},
	// 条件
	"$cond": {}, "$ifNull": {}, "$switch": {},
	// 日期
	"$dateAdd": {}, "$dateSubtract": {}, "$dateDiff": {}, "$dateTrunc": {},
	"$dateToString": {}, "$dateFromString": {}, "$dateToParts": {},
	"$dateFromParts": {}, "$toDate": {}, "$year": {}, "$month": {},
	"$dayOfMonth": {}, "$hour": {}, "$minute": {}, "$second": {},
	"$millisecond": {}, "$dayOfYear": {}, "$dayOfWeek": {}, "$week": {},
	"$isoWeek": {}, "$isoWeekYear": {}, "$isoDayOfWeek": {},
	// 字符串
	"$concat": {}, "$substr": {}, "$substrBytes": {}, "$substrCP": {},
	"$toLower": {}, "$toUpper": {}, "$strLenCP": {}, "$strLenBytes": {},
	"$split": {}, "$trim": {}, "$ltrim": {}, "$rtrim": {}, "$indexOfCP": {},
	"$regexMatch": {}, "$regexFind": {}, "$regexFindAll": {},
	"$replaceOne": {}, "$replaceAll": {}, "$strcasecmp": {},
	// 类型与对象
	"$type": {}, "$convert": {}, "$toBool": {}, "$toDouble": {}, "$toInt": {},
	"$toLong": {}, "$toDecimal": {}, "$toString": {}, "$isNumber": {},
	"$toObjectId": {}, "$literal": {}, "$mergeObjects": {}, "$objectToArray": {},
	// 累加器
	"$sum": {}, "$avg": {}, "$min": {}, "$max": {}, "$push": {}, "$addToSet": {},
	"$stdDevPop": {}, "$stdDevSamp": {}, "$count": {},
	// 变量与其它
	"$let": {}, "$in": {}, "$rand": {}, "$meta": {},
}

// variables 是字符串里允许的 $$ 变量。
var variables = map[string]struct{}{
	"$$NOW": {}, "$$ROOT": {}, "$$CURRENT": {}, "$$REMOVE": {},
	"$$DESCEND": {}, "$$PRUNE": {}, "$$KEEP": {},
}

// blockedOperators 是明确禁止的高风险操作符。
var blockedOperators = map[string]string{
	"$where":       "允许执行 JavaScript，只读环境禁止",
	"$function":    "允许执行 JavaScript，只读环境禁止",
	"$accumulator": "允许执行 JavaScript，只读环境禁止",
}

// operatorHints 针对模型常见写法错误给出替代方案。
var operatorHints = map[string]string{
	"$date":         "日期格式化用 $dateToString，按单位截断用 $dateTrunc，取当前时间用变量 $$NOW",
	"$now":          "取当前时间用变量 $$NOW，例如 {\"$lt\":[\"$heartbeat_at\",\"$$NOW\"]}",
	"$datetime":     "日期格式化用 $dateToString，当前时间用 $$NOW",
	"$timestamp":    "时间戳用 $toLong 或 $toDate 转换",
	"$oid":          "不支持扩展 JSON 写法，ID 直接传字符串",
	"$numberInt":    "不支持扩展 JSON 写法，数字直接传数值",
	"$numberLong":   "不支持扩展 JSON 写法，数字直接传数值",
	"$numberDouble": "不支持扩展 JSON 写法，数字直接传数值",
	"$substr":       "$substr 已废弃，改用 $substrBytes 或 $substrCP",
	"$group_by":     "分组阶段写 {\"$group\": {\"_id\": \"$字段\", ...}}",
	"$sum_count":    "计数用 {\"$sum\": 1}",
}

type pipelineError struct {
	msg string
}

func (e *pipelineError) Error() string { return e.msg }

func pipelineErrf(format string, args ...any) error {
	return &pipelineError{msg: fmt.Sprintf(format, args...)}
}

// preparePipeline 校验聚合管道，并保证结果规模有上限。
//
// 校验在发给 MongoDB 之前完成，能把「$date 不是表达式」这类错误
// 变成可执行的修改建议；同时自动补 $limit，避免模型漏写导致全量读取。
func preparePipeline(pipeline []map[string]any) ([]map[string]any, error) {
	if len(pipeline) == 0 {
		return nil, pipelineErrf("pipeline 不能为空，至少包含一个 $match 阶段")
	}
	if len(pipeline) > maxPipelineStages {
		return nil, pipelineErrf("pipeline 最多 %d 个阶段，当前 %d 个；请合并或删减阶段", maxPipelineStages, len(pipeline))
	}
	if err := validateStages("", pipeline); err != nil {
		return nil, err
	}

	lookups := 0
	for _, stage := range pipeline {
		if _, ok := stage["$lookup"]; ok {
			lookups++
		}
	}
	if lookups > maxLookupStages {
		return nil, pipelineErrf("pipeline 最多允许 %d 个 $lookup，当前 %d 个", maxLookupStages, lookups)
	}

	out := make([]map[string]any, len(pipeline), len(pipeline)+1)
	copy(out, pipeline)
	out = applyFacetLimits(out)

	last := len(out) - 1
	if raw, ok := out[last]["$limit"]; ok {
		limit, valid := toInt64(raw)
		if !valid {
			return nil, pipelineErrf("最后一个阶段的 $limit 必须是整数")
		}
		if limit < 1 {
			return nil, pipelineErrf("$limit 必须大于 0")
		}
		if limit > maxAggregateDocs {
			cloned := cloneMap(out[last])
			cloned["$limit"] = maxAggregateDocs
			out[last] = cloned
		}
		return out, nil
	}

	return append(out, map[string]any{"$limit": maxAggregateDocs}), nil
}

// applyFacetLimits 给每个 $facet 子管道补上 $limit。
// $facet 的最终输出只有一条文档，外层 $limit 限制不到子管道，
// 不处理的话子管道可能把整库数据装进数组。
func applyFacetLimits(pipeline []map[string]any) []map[string]any {
	out := make([]map[string]any, len(pipeline))
	for index, stage := range pipeline {
		raw, ok := stage["$facet"]
		if !ok {
			out[index] = stage
			continue
		}
		facets, ok := toMap(raw)
		if !ok {
			out[index] = stage
			continue
		}

		cloned := make(map[string]any, len(facets))
		for name, value := range facets {
			stages, err := toStages(value)
			if err != nil {
				cloned[name] = value
				continue
			}
			cloned[name] = limitStages(stages)
		}

		copied := cloneMap(stage)
		copied["$facet"] = cloned
		out[index] = copied
	}
	return out
}

func limitStages(stages []map[string]any) []map[string]any {
	if len(stages) == 0 {
		return []map[string]any{{"$limit": maxAggregateDocs}}
	}

	out := make([]map[string]any, len(stages), len(stages)+1)
	copy(out, stages)

	last := len(out) - 1
	raw, ok := out[last]["$limit"]
	if !ok {
		return append(out, map[string]any{"$limit": maxAggregateDocs})
	}
	limit, valid := toInt64(raw)
	if !valid || limit <= maxAggregateDocs {
		return out
	}
	cloned := cloneMap(out[last])
	cloned["$limit"] = maxAggregateDocs
	out[last] = cloned
	return out
}

func validateStages(prefix string, stages []map[string]any) error {
	for index, stage := range stages {
		where := fmt.Sprintf("%s第 %d 个阶段", prefix, index+1)
		if err := validateStage(where, stage); err != nil {
			return err
		}
	}
	return nil
}

func validateStage(where string, stage map[string]any) error {
	if len(stage) != 1 {
		return pipelineErrf("%s 必须只包含一个操作符键，实际有 %d 个；每个阶段写成 {\"$stage\": ...} 的形式", where, len(stage))
	}

	for name, value := range stage {
		if !strings.HasPrefix(name, "$") {
			return pipelineErrf("%s 的键 %q 必须以 $ 开头", where, name)
		}
		if reason, ok := blockedStages[name]; ok {
			return pipelineErrf("%s 使用了不允许的阶段 %s：%s", where, name, reason)
		}
		if _, ok := allowedStages[name]; !ok {
			return pipelineErrf("%s 使用了不支持的阶段 %s%s", where, name, stageHint(name))
		}

		stageWhere := where + " " + name
		switch name {
		case "$match":
			return validateQuery(stageWhere, value)
		case "$lookup":
			return validateLookup(stageWhere, value)
		case "$facet":
			return validateFacet(stageWhere, value)
		case "$sort":
			return validateSortStage(stageWhere, value)
		case "$skip":
			return validateSkipStage(stageWhere, value)
		case "$sample":
			return validateSampleStage(stageWhere, value)
		case "$count":
			if text, ok := value.(string); !ok || strings.TrimSpace(text) == "" {
				return pipelineErrf("%s 必须是非空字符串，例如 {\"$count\": \"total\"}", stageWhere)
			}
			return nil
		default:
			return validateExpression(stageWhere, value)
		}
	}

	return nil
}

func validateLookup(where string, value any) error {
	fields, ok := toMap(value)
	if !ok {
		return pipelineErrf("%s 必须是对象，例如 {\"from\":\"broker\",\"localField\":\"broker.slug\",\"foreignField\":\"slug\",\"as\":\"broker_info\"}", where)
	}

	for key, item := range fields {
		if key != "pipeline" {
			if err := validateExpression(where+"."+key, item); err != nil {
				return err
			}
			continue
		}
		stages, err := toStages(item)
		if err != nil {
			return pipelineErrf("%s.pipeline %s", where, err)
		}
		if err := validateStages(where+".pipeline ", stages); err != nil {
			return err
		}
	}

	return nil
}

func validateFacet(where string, value any) error {
	facets, ok := toMap(value)
	if !ok || len(facets) == 0 {
		return pipelineErrf("%s 必须是非空对象，每个字段对应一条子管道", where)
	}

	names := make([]string, 0, len(facets))
	for name := range facets {
		names = append(names, name)
	}
	sort.Strings(names)

	for _, name := range names {
		stages, err := toStages(facets[name])
		if err != nil {
			return pipelineErrf("%s.%s %s", where, name, err)
		}
		if err := validateStages(where+"."+name+" ", stages); err != nil {
			return err
		}
	}

	return nil
}

func validateSortStage(where string, value any) error {
	fields, ok := toMap(value)
	if !ok || len(fields) == 0 {
		return pipelineErrf("%s 必须是非空对象，例如 {\"$sort\": {\"heartbeat_at\": -1}}", where)
	}

	for field, raw := range fields {
		dir, valid := toInt64(raw)
		if !valid || (dir != 1 && dir != -1) {
			return pipelineErrf("%s 的字段 %q 必须是 1 或 -1，不能是 %v", where, field, raw)
		}
	}

	return nil
}

func validateSkipStage(where string, value any) error {
	skip, ok := toInt64(value)
	if !ok || skip < 0 {
		return pipelineErrf("%s 必须是非负整数", where)
	}
	if skip > maxSkipDocuments {
		return pipelineErrf("%s 最大 %d，当前 %d", where, maxSkipDocuments, skip)
	}
	return nil
}

func validateSampleStage(where string, value any) error {
	fields, ok := toMap(value)
	if !ok {
		return pipelineErrf("%s 必须是对象，例如 {\"$sample\": {\"size\": 20}}", where)
	}
	size, valid := toInt64(fields["size"])
	if !valid || size < 1 {
		return pipelineErrf("%s.size 必须是正整数", where)
	}
	if size > maxSampleDocs {
		return pipelineErrf("%s.size 最大 %d，当前 %d", where, maxSampleDocs, size)
	}
	return nil
}

func validateExpression(where string, value any) error {
	switch item := value.(type) {
	case nil, bool, int, int32, int64, float32, float64, json.Number:
		return nil
	case string:
		if strings.HasPrefix(item, "$$") {
			if _, ok := variables[item]; !ok {
				return pipelineErrf("%s 使用了未知变量 %s；可用变量：%s", where, item, strings.Join(sortedKeys(variables), " "))
			}
		}
		return nil
	case map[string]any:
		return validateExpressionMap(where, item)
	case bson.M:
		return validateExpressionMap(where, map[string]any(item))
	case bson.D:
		for _, field := range item {
			if strings.HasPrefix(field.Key, "$") {
				if err := checkExpressionOperator(where, field.Key); err != nil {
					return err
				}
			}
			if err := validateExpression(where+"."+field.Key, field.Value); err != nil {
				return err
			}
		}
		return nil
	case []any:
		for index, entry := range item {
			if err := validateExpression(fmt.Sprintf("%s[%d]", where, index), entry); err != nil {
				return err
			}
		}
		return nil
	case bson.A:
		for index, entry := range item {
			if err := validateExpression(fmt.Sprintf("%s[%d]", where, index), entry); err != nil {
				return err
			}
		}
		return nil
	default:
		return nil
	}
}

func validateExpressionMap(where string, fields map[string]any) error {
	names := make([]string, 0, len(fields))
	for name := range fields {
		names = append(names, name)
	}
	sort.Strings(names)

	for _, name := range names {
		if strings.HasPrefix(name, "$") {
			if err := checkExpressionOperator(where, name); err != nil {
				return err
			}
		}
		if err := validateExpression(where+"."+name, fields[name]); err != nil {
			return err
		}
	}

	return nil
}

func checkExpressionOperator(where, name string) error {
	if reason, ok := blockedOperators[name]; ok {
		return pipelineErrf("%s 使用了不允许的操作符 %s：%s", where, name, reason)
	}
	if _, ok := expressionOperators[name]; ok {
		return nil
	}
	return pipelineErrf("%s 使用了未知的聚合表达式 %s%s", where, name, operatorHint(name, expressionOperators))
}

// validateQuery 校验 find/count/distinct 的 filter，以及 $match 条件。
//
// 只做操作符层面的检查：字段名、字面量原样放行，
// 避免把合法查询误判为错误。
func validateQuery(where string, value any) error {
	switch item := value.(type) {
	case nil, bool, int, int32, int64, float32, float64, json.Number, string:
		return nil
	case map[string]any:
		return validateQueryMap(where, item)
	case bson.M:
		return validateQueryMap(where, map[string]any(item))
	case bson.D:
		fields := make(map[string]any, len(item))
		for _, field := range item {
			fields[field.Key] = field.Value
		}
		return validateQueryMap(where, fields)
	case []any:
		for index, entry := range item {
			if err := validateQuery(fmt.Sprintf("%s[%d]", where, index), entry); err != nil {
				return err
			}
		}
		return nil
	case bson.A:
		for index, entry := range item {
			if err := validateQuery(fmt.Sprintf("%s[%d]", where, index), entry); err != nil {
				return err
			}
		}
		return nil
	default:
		return nil
	}
}

func validateQueryMap(where string, fields map[string]any) error {
	names := make([]string, 0, len(fields))
	for name := range fields {
		names = append(names, name)
	}
	sort.Strings(names)

	for _, name := range names {
		value := fields[name]
		if !strings.HasPrefix(name, "$") {
			if err := validateQuery(where+"."+name, value); err != nil {
				return err
			}
			continue
		}
		if reason, ok := blockedOperators[name]; ok {
			return pipelineErrf("%s 使用了不允许的操作符 %s：%s", where, name, reason)
		}
		if _, ok := queryOperators[name]; !ok {
			if _, isExpression := expressionOperators[name]; isExpression {
				return pipelineErrf("%s 的 %s 是聚合表达式，不能直接写在查询条件里；请包进 $expr，例如 {\"$expr\": {\"$lte\": [\"$字段\", \"$$NOW\"]}}", where, name)
			}
			return pipelineErrf("%s 使用了未知的查询操作符 %s%s", where, name, operatorHint(name, queryOperators))
		}

		switch name {
		case "$expr":
			if err := validateExpression(where+".$expr", value); err != nil {
				return err
			}
		case "$and", "$or", "$nor":
			items, ok := toSlice(value)
			if !ok {
				return pipelineErrf("%s.%s 必须是条件数组", where, name)
			}
			for index, entry := range items {
				if err := validateQuery(fmt.Sprintf("%s.%s[%d]", where, name, index), entry); err != nil {
					return err
				}
			}
		case "$not", "$elemMatch":
			if err := validateQuery(where+"."+name, value); err != nil {
				return err
			}
		case "$in", "$nin", "$all", "$size", "$type", "$regex", "$options",
			"$mod", "$text", "$jsonSchema", "$comment", "$maxDistance", "$minDistance":
			// 这些操作符的值是字面量或专用结构，不再递归检查。
		default:
			if err := validateQuery(where+"."+name, value); err != nil {
				return err
			}
		}
	}

	return nil
}

func operatorHint(name string, known map[string]struct{}) string {
	parts := make([]string, 0, 2)
	if hint, ok := operatorHints[name]; ok {
		parts = append(parts, hint)
	}
	if suggestions := suggestOperators(name, known); len(suggestions) > 0 {
		parts = append(parts, "相近的可用操作符："+strings.Join(suggestions, " "))
	}
	if len(parts) == 0 {
		return "；只使用 MongoDB 官方操作符，不要自造名称"
	}
	return "；" + strings.Join(parts, "；")
}

func stageHint(name string) string {
	if suggestions := suggestOperators(name, allowedStages); len(suggestions) > 0 {
		return "；相近的可用阶段：" + strings.Join(suggestions, " ")
	}
	return "；可用阶段：" + strings.Join(sortedKeys(allowedStages), " ")
}

func suggestOperators(name string, known map[string]struct{}) []string {
	out := make([]string, 0, 8)
	for candidate := range known {
		if strings.HasPrefix(candidate, name) || strings.HasPrefix(name, candidate) {
			out = append(out, candidate)
		}
	}
	sort.Strings(out)
	if len(out) > 8 {
		out = out[:8]
	}
	return out
}

func sortedKeys(set map[string]struct{}) []string {
	out := make([]string, 0, len(set))
	for key := range set {
		out = append(out, key)
	}
	sort.Strings(out)
	return out
}

func toMap(value any) (map[string]any, bool) {
	switch item := value.(type) {
	case map[string]any:
		return item, true
	case bson.M:
		return map[string]any(item), true
	case bson.D:
		out := make(map[string]any, len(item))
		for _, field := range item {
			out[field.Key] = field.Value
		}
		return out, true
	default:
		return nil, false
	}
}

func toSlice(value any) ([]any, bool) {
	switch item := value.(type) {
	case []any:
		return item, true
	case bson.A:
		return []any(item), true
	default:
		return nil, false
	}
}

func toStages(value any) ([]map[string]any, error) {
	switch item := value.(type) {
	case []map[string]any:
		return item, nil
	case []any:
		out := make([]map[string]any, 0, len(item))
		for index, entry := range item {
			stage, ok := toMap(entry)
			if !ok {
				return nil, fmt.Errorf("的第 %d 项必须是对象", index+1)
			}
			out = append(out, stage)
		}
		return out, nil
	default:
		return nil, fmt.Errorf("必须是阶段数组")
	}
}

func toInt64(value any) (int64, bool) {
	switch item := value.(type) {
	case int:
		return int64(item), true
	case int32:
		return int64(item), true
	case int64:
		return item, true
	case float32:
		if float64(item) == math.Trunc(float64(item)) {
			return int64(item), true
		}
	case float64:
		if item == math.Trunc(item) {
			return int64(item), true
		}
	case json.Number:
		if parsed, err := item.Int64(); err == nil {
			return parsed, true
		}
	}
	return 0, false
}

func cloneMap(fields map[string]any) map[string]any {
	out := make(map[string]any, len(fields))
	for key, value := range fields {
		out[key] = value
	}
	return out
}
