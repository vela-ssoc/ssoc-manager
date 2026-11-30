package einotool

import (
	"context"

	"github.com/cloudwego/eino/components/tool"
	psdisk "github.com/shirou/gopsutil/v4/disk"
	pshost "github.com/shirou/gopsutil/v4/host"
	psmem "github.com/shirou/gopsutil/v4/mem"
	psnet "github.com/shirou/gopsutil/v4/net"
	psprocess "github.com/shirou/gopsutil/v4/process"
	"github.com/vela-ssoc/ssoc-common-mb/psutil"
	"github.com/vela-ssoc/ssoc-manager/agentic/einox"
	"github.com/vela-ssoc/ssoc-manager/appv3/request"
	"github.com/vela-ssoc/ssoc-manager/appv3/response"
)

type System struct {
}

func NewSystem() *System {
	return new(System)
}

func (s *System) NewEinoTool(_ context.Context, btf einox.BaseToolFactory, _ einox.Session) ([]tool.BaseTool, error) {
	return btf.Builder().
		Add(
			"system_network_interfaces",
			"读取管理端所在主机当前的网卡和 IP 地址，用于诊断本机网络配置；不查询探针或中继节点。",
			s.interfaces,
		).
		Add(
			"system_network_connections",
			"读取管理端所在主机当前的网络连接；kind 可选 all、tcp 或 udp。"+
				"用于实时排障，不是历史连接记录，也不代表其他节点。",
			s.connections,
		).
		Add(
			"system_process_list",
			"列出管理端所在主机当前进程，仅在用户需要进程清单或查找 PID 时调用；"+
				"查询单个进程详情请用 system_process_info。",
			s.processes,
		).
		Add(
			"system_process_info",
			"按 PID 查询管理端所在主机的单个进程详情。PID 应来自用户输入或 system_process_list；"+
				"不要将探针或中继节点的 PID 用于此工具。",
			s.process,
		).
		Add(
			"system_memory_stat",
			"读取管理端所在主机当前内存统计，适合回答当前总量、已用量、可用量和使用率；"+
				"这是当前快照，不提供历史趋势或其他节点数据。",
			s.memory,
		).
		Add(
			"system_disk_partitions",
			"列出管理端所在主机的磁盘分区和挂载点。查询分区容量但路径未知时，"+
				"先用此工具获取挂载点，再调用 system_disk_usage。",
			s.partitions,
		).
		Add(
			"system_disk_usage",
			"查询管理端所在主机指定 path 的磁盘总量、已用量、可用量和使用率。"+
				"path 必须是本机有效路径；未知时先调用 system_disk_partitions。"+
				"返回当前快照，不提供历史趋势。",
			s.diskUsage,
		).
		Add(
			"system_host_info",
			"读取管理端所在主机的主机名、操作系统、内核、启动时间和运行时长等信息；"+
				"不查询探针或中继节点，也不提供性能时序。",
			s.host,
		).
		Build()
}

func (s *System) interfaces(ctx context.Context, _ request.Empty) (*response.Records[psnet.InterfaceStat], error) {
	stats, err := psnet.InterfacesWithContext(ctx)
	if err != nil {
		return nil, err
	}
	ret := &response.Records[psnet.InterfaceStat]{Records: stats}

	return ret, nil
}

func (s *System) connections(ctx context.Context, in request.SystemNetworkConnection) (*response.Records[psnet.ConnectionStat], error) {
	stats, err := psnet.ConnectionsWithContext(ctx, in.Kind)
	if err != nil {
		return nil, err
	}
	ret := &response.Records[psnet.ConnectionStat]{Records: stats}

	return ret, nil
}

func (s *System) processes(ctx context.Context, _ request.Empty) (*response.Records[*psutil.ProcessInfo], error) {
	infos, err := psutil.ProcessesWithContext(ctx)
	if err != nil {
		return nil, err
	}
	ret := &response.Records[*psutil.ProcessInfo]{Records: infos}

	return ret, nil
}

func (s *System) process(ctx context.Context, in request.SystemPID) (*psutil.ProcessInfo, error) {
	proc, err := psprocess.NewProcessWithContext(ctx, in.PID)
	if err != nil {
		return nil, err
	}

	return psutil.ProcessInfoLookup(ctx, proc)
}

func (s *System) memory(ctx context.Context, _ request.Empty) (*psmem.VirtualMemoryStat, error) {
	return psmem.VirtualMemoryWithContext(ctx)
}

func (s *System) partitions(ctx context.Context, _ request.Empty) (*response.Records[psdisk.PartitionStat], error) {
	stats, err := psdisk.PartitionsWithContext(ctx, true)
	if err != nil {
		return nil, err
	}
	ret := &response.Records[psdisk.PartitionStat]{Records: stats}

	return ret, nil
}

func (s *System) diskUsage(ctx context.Context, in request.SystemDiskUsage) (*psdisk.UsageStat, error) {
	return psdisk.UsageWithContext(ctx, in.Path)
}

func (s *System) host(ctx context.Context, _ request.Empty) (*pshost.InfoStat, error) {
	return pshost.InfoWithContext(ctx)
}
