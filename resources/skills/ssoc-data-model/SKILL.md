---
name: ssoc-data-model
description: SSOC 平台 MongoDB 数据模型速查：agent（探针）、broker（中继）、两份连接历史、certificate（TLS 证书）、cmdb（CMDB 资产）的用途、字段、枚举和关联关系。写 mongo_find / mongo_find_one / mongo_distinct / mongo_aggregate 之前先读本技能。
---

# SSOC 数据模型

只能访问下面 6 个集合，其它集合会被工具直接拒绝。所有字段名都是小写下划线。

| 集合                     | 含义                           | 关联键                                                                     |
|--------------------------|--------------------------------|----------------------------------------------------------------------------|
| `agent`                  | 探针节点（被管主机上的 Agent） | `idv1` → `agent_connect_history.agent_idv1`；`broker.slug` → `broker.slug` |
| `agent_connect_history`  | 探针连接历史                   | `agent_idv1` → `agent.idv1`                                                |
| `broker`                 | 中继节点                       | `slug` 是唯一标识                                                          |
| `broker_connect_history` | 中继连接历史                   | `slug` → `broker.slug`，`broker_id` → `broker._id`                         |
| `certificate`            | TLS 证书                       | 无                                                                         |
| `cmdb`                   | CMDB 资产                      | `ssoc_agent.idv1` → `agent.idv1`                                           |

## agent（探针节点）

| 字段                        | 说明                                                                                                                                                                                  |
|-----------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `_id` / `idv1`              | 新 ID（ObjectID）/ V1 老 ID（int64）。连接历史用 `idv1` 关联                                                                                                                          |
| `machine_id`                | 机器码，业务上常用唯一键                                                                                                                                                              |
| `status`                    | **0 离线 / 1 在线 / 2 标记删除**。默认要排除 2                                                                                                                                        |
| `tags`                      | `[{type,name}]`，`type`：0 内置 / 1 人工 / 2 程序上报                                                                                                                                 |
| `broker`                    | 所在中继节点 `{id, idv1, slug, name}`                                                                                                                                                 |
| `unload`                    | 静默模式                                                                                                                                                                              |
| `active_streams`            | 当前活跃子流数                                                                                                                                                                        |
| `heartbeat_at`              | 最近心跳时间（UTC），判断"最近是否汇报"用它                                                                                                                                           |
| `disconnect_at`             | 最近断开时间                                                                                                                                                                          |
| `created_at` / `updated_at` | 入库 / 更新时间                                                                                                                                                                       |
| `execute_stat`              | 程序信息：`goos`、`goarch`、`version`、`unstable`、`customized`、`pid`、`args`、`hostname`、`workdir`、`executable`                                                                   |
| `tunnel_stat`               | 隧道统计：`library`、`module`、`inet`、`connected_at`、`cumulative`、`local_addr`、`remote_addr`、`receive_bytes`、`transmit_bytes`                                                   |
| `cmdb`                      | 探针上报的机器信息（`NodeCMDB`）：`ci_type`、`app_name`、`department`、`idc`、`cpu`、`cpu_count`、`private_ip`、`ipv6`、`os_version`、`comment`、`description`、`app_duty`、`op_duty` |

注意：`agent.cmdb` 是探针自己上报的子集，**不是** `cmdb` 集合里的资产文档，两者靠主机名 / 内网 IP 对应，不保证一致。

## broker（中继节点）

| 字段                                    | 说明                                                              |
|-----------------------------------------|-------------------------------------------------------------------|
| `_id` / `idv1` / `slug`                 | `slug` 是唯一标识，URL 和路由里都用它                             |
| `name`                                  | 名称                                                              |
| `secret`                                | **敏感，禁止投影和输出**                                          |
| `status`                                | bool，true 在线                                                   |
| `exposes`                               | 暴露地址 `[{name, addr, server_name}]`                            |
| `config`                                | 配置 `server` / `logger` / `database`；子项为 null 表示继承中心端 |
| `active_streams`                        | 活跃子流数                                                        |
| `heartbeat_at` / `disconnect_at`        | 心跳 / 断开时间                                                   |
| `execute_stat` / `tunnel_stat` / `cmdb` | 与 agent 同结构                                                   |

## agent_connect_history（探针连接历史）

| 字段              | 说明                                    |
|-------------------|-----------------------------------------|
| `agent_idv1`      | 对应 `agent.idv1`，**不是** `agent._id` |
| `broker`          | 断开时所在中继 `{id, idv1, slug, name}` |
| `seconds`         | 本次连接时长（秒）                      |
| `disconnected_at` | 断开时间（UTC），历史按它倒序           |
| `execute_stat`    | 断开时的程序信息（版本、GOOS 等）       |
| `tunnel_stat`     | 隧道统计，字段同 agent                  |

## broker_connect_history（中继连接历史）

字段与探针历史同构，关联键换成 `broker_id`（→ `broker._id`）和 `slug`（→ `broker.slug`）。

## certificate（TLS 证书）

| 字段                                                              | 说明                                                                                                                                                       |
|-------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `common_name`                                                     | 证书 CN                                                                                                                                                    |
| `dns_names` / `ip_addresses` / `email_addresses` / `uris`         | Subject Alternative Name 列表                                                                                                                              |
| `not_before` / `not_after`                                        | 生效 / 到期时间（UTC），到期检查用 `not_after`                                                                                                             |
| `issuer` / `subject`                                              | `{country, organization, organizational_unit, locality, province, street_address, postal_code, serial_number, common_name}`，除 `serial_number` 外都是数组 |
| `signature_algorithm` / `version`                                 | 签名算法 / X.509 版本                                                                                                                                      |
| `certificate_sha256` / `public_key_sha256` / `private_key_sha256` | 指纹                                                                                                                                                       |
| `public_key` / `private_key`                                      | **敏感，禁止投影和输出**                                                                                                                                   |

## cmdb（CMDB 资产）

`ci_id`（int64）和 `ci_type` 是主键组合。`ci_type` 取值：

| ci_type        | 含义       | 该类型的唯一标识  |
|----------------|------------|-------------------|
| `department`   | 部门节点   | —                 |
| `server`       | 物理机     | `sn`              |
| `vserver`      | 虚拟机     | `uuid`            |
| `fund_vserver` | 基金虚拟机 | `uuid`            |
| `docker`       | 容器       | `instance_id`     |
| `public_cloud` | 公有云     | `public_cloud_id` |

常用字段：

- 标识：`name`、`hostname`、`sn`、`uuid`、`instance_id`、`public_cloud_id`、`asset_id`
- 网络（**数组**）：`private_ip`、`host_ip`、`ipv6`、`float_ip`、`ctc_ip`、`cnc_ip`、`cmc_ip`、`vip`
- 位置：`idc`、`server_room`、`rack`、`region`、`zone`
- 归属：`department`（**完整路径，斜杠分隔**）、`business`、`app_name`、`payer`、`tags`
- 状态：`status`（业务状态，如 在线 / 待用）、`asset_status`（未使用 / 使用中 / 已报废）、`deleted`
- 硬件：`cpu`、`cpu_count`、`logic_cpu_count`、`hyper_threading`、`ram`、`ram_size`、`harddisk`、`raid`、`vcpu_count`、`vmem_size`
- 系统：`os_name`、`os_type`、`os_version`、`kernel_version`、`os_arch`、`env`
- 责任人（数组）：`app_duty`、`op_duty`、`sys_duty`、`rd_duty`，元素为 `{job_number, name, company}`
- 关联探针：`ssoc_agent` = `{idv1, status, machine_id, version, broker}`，`status`：0 离线 / 1 在线 / 2 删除
- 关联中继：`ssoc_broker` = `{id, status, slug, name, version}`，只有该资产本身是中继节点时才有
- 时间：`created_at` / `updated_at` 是 SSOC 导入时间；`created_time` / `update_time` 是外部 CMDB 的原始时间字符串

## 查询约束

- 只读。禁止 `$out`、`$merge`、`$where`、`$function`、`$accumulator`、`$graphLookup`、`$unionWith`、`$documents` 和各类系统统计阶段。
- `mongo_find`：`limit` 必填 1~200，`skip` 最大 10000。
- `mongo_aggregate`：最多 20 个阶段、最多 2 个 `$lookup`；**系统会自动补 `$limit 200`**，把更大的 `$limit` 收敛到 200，所以不必自己算返回条数。
- 允许的聚合阶段：`$match` `$group` `$sort` `$limit` `$skip` `$project` `$unset` `$addFields` `$set` `$count` `$facet` `$bucket` `$bucketAuto` `$sortByCount` `$sample` `$unwind` `$replaceRoot` `$replaceWith` `$lookup` `$redact`。
- 管道在发给 MongoDB 之前会校验阶段名、表达式操作符、排序方向和 `$$变量`。报错会指出第几个阶段并给出替代写法，按提示改一次即可。
- **查询出错不会中断对话**：参数校验失败、filter/pipeline 写错、MongoDB 执行报错都会写进结果的 `error` 字段。看到 `error` 就按提示修正后重试一次；连续两次失败就换更简单的查询，或直接告诉用户当前查不了。
- 时间统一按 UTC 存储，用户说「最近 7 天」要先换算成绝对时间再查。
- 字段不确定时先用 `mongo_find` + `limit=1` 看一条真实文档，不要猜。
- 数量、占比的分母用 `mongo_count_documents`，枚举值用 `mongo_distinct`。

## 日期与时间写法（最容易出错）

`$date` 不是 MongoDB 表达式，写了会直接报 `Unrecognized expression '$date'`。

| 目的 | 正确写法 |
| --- | --- |
| 当前时间 | `$$NOW`（变量，不是 `$NOW`） |
| 日期转字符串 | `{"$dateToString": {"date": "$disconnected_at", "format": "%Y-%m-%d"}}` |
| 按天/小时截断 | `{"$dateTrunc": {"date": "$disconnected_at", "unit": "day"}}` |
| 字符串转日期 | `{"$toDate": "$created_at"}` |
| 时间加减 | `{"$dateSubtract": {"startDate": "$$NOW", "unit": "day", "amount": 7}}` |

**聚合表达式不能直接写在普通查询条件里**，必须包进 `$expr`：

```json
{"disconnected_at": {"$gte": {"$dateSubtract": {"startDate": "$$NOW", "unit": "day", "amount": 7}}}}
```

上面这种写法会被拒绝，正确形式是：

```json
{"$expr": {"$gte": ["$disconnected_at", {"$dateSubtract": {"startDate": "$$NOW", "unit": "day", "amount": 7}}]}}
```

## 近 7 天按天趋势（完整示例）

```json
{
  "collection": "agent_connect_history",
  "pipeline": [
    {"$match": {"$expr": {"$gte": ["$disconnected_at", {"$dateSubtract": {"startDate": "$$NOW", "unit": "day", "amount": 7}}]}}},
    {"$group": {
      "_id": {"$dateToString": {"date": "$disconnected_at", "format": "%Y-%m-%d"}},
      "events": {"$sum": 1},
      "agents": {"$addToSet": "$agent_idv1"}
    }},
    {"$project": {"_id": 0, "day": "$_id", "events": 1, "agents": {"$size": "$agents"}}},
    {"$sort": {"day": 1}}
  ]
}
```

`events` 是断开事件数，`agents` 是按节点去重后的数量，两者不能混称「离线设备数」。

## 常用查询

在线 / 离线数量（排除已删除）：

```json
{
  "collection": "agent",
  "pipeline": [
    {
      "$match": {
        "status": {
          "$ne": 2
        }
      }
    },
    {
      "$group": {
        "_id": "$status",
        "count": {
          "$sum": 1
        }
      }
    }
  ]
}
```

某个中继下的离线探针：

```json
{
  "collection": "agent",
  "filter": {
    "status": 0,
    "broker.slug": "local-dev"
  },
  "projection": {
    "machine_id": 1,
    "broker": 1,
    "heartbeat_at": 1
  },
  "limit": 50
}
```

近 7 天连接最频繁的探针（`<7天前>` 换成 UTC 绝对时间）：

```json
{
  "collection": "agent_connect_history",
  "pipeline": [
    {
      "$match": {
        "disconnected_at": {
          "$gte": "<7天前>"
        }
      }
    },
    {
      "$group": {
        "_id": "$agent_idv1",
        "count": {
          "$sum": 1
        },
        "seconds": {
          "$sum": "$seconds"
        }
      }
    },
    {
      "$sort": {
        "count": -1
      }
    },
    {
      "$limit": 20
    }
  ]
}
```

30 天内到期的证书：

```json
{
  "collection": "certificate",
  "filter": {
    "not_after": {
      "$gte": "<now>",
      "$lte": "<30天后>"
    }
  },
  "projection": {
    "common_name": 1,
    "dns_names": 1,
    "not_after": 1,
    "issuer": 1
  },
  "limit": 100
}
```

某个部门下的物理机（部门是完整路径，用前缀正则匹配子部门）：

```json
{
  "collection": "cmdb",
  "filter": {
    "ci_type": "server",
    "department": {
      "$regex": "^财务部/"
    }
  },
  "projection": {
    "hostname": 1,
    "private_ip": 1,
    "idc": 1,
    "ssoc_agent": 1
  },
  "limit": 50
}
```

装了探针且在线的资产：

```json
{
  "collection": "cmdb",
  "filter": {
    "ssoc_agent.status": 1
  },
  "projection": {
    "hostname": 1,
    "private_ip": 1,
    "ssoc_agent": 1
  },
  "limit": 50
}
```