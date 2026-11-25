package einotool

import (
	"context"

	"github.com/cloudwego/eino/components/tool"
	psdisk "github.com/shirou/gopsutil/v4/disk"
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

func (s *System) NewEinoTool(btf einox.BaseToolFactory, _ einox.Session) ([]tool.BaseTool, error) {
	return btf.Builder().
		Add("system_network_interfaces", "获取管理端节点机器的网卡简要信息", s.interfaces).
		Add("system_network_connections", "获取管理端节点机器的网络连接列表信息", s.connections).
		Add("system_process_list", "获取程序自身（管理端节点）所在机器的进程信息", s.processes).
		Add("system_process_info", "根据 PID 获取管理端节点机器的进程详细信息", s.process).
		Add("system_memory_stat", "管理端节点机器内存占用信息", s.memory).
		Add("system_disk_partitions", "管理端节点机器磁盘分区信息", s.partitions).
		Add("system_disk_usage", "查看管理端节点机器磁盘用量信息", s.diskUsage).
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
