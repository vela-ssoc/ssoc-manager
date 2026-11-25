const TOOL_LABELS: Record<string, string> = {
  send_a2ui_json_to_client: "渲染画布",
  mongo_list_collections: "列出可访问集合",
  mongo_find: "查询数据",
  mongo_find_one: "查询详情",
  mongo_distinct: "查询枚举值",
  mongo_count_documents: "统计数量",
  mongo_aggregate: "聚合统计",
  system_network_interfaces: "读取网卡信息",
  system_network_connections: "读取网络连接",
  system_process_list: "读取进程列表",
  system_process_info: "读取进程详情",
}

export function toolLabel(name: string) {
  return TOOL_LABELS[name] ?? name
}
