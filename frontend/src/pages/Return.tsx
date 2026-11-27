import React, { useState, useMemo } from 'react';
import {
    Table,
    Tag,
    Button,
    Card,
    Input,
    DatePicker,
    Tabs,
    Image,
    Pagination,
    Grid,
    Avatar,
} from 'antd';
import type { TableColumnsType } from 'antd';
import {
    SearchOutlined,
    FilterOutlined,
    CheckCircleOutlined,
    ClockCircleOutlined,
    CheckOutlined,
} from '@ant-design/icons';
import {
    RotateCcw,
    PackageCheck,
    AlertTriangle,
    Clock,
    Sparkles,
    ShieldCheck,
    Layers,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';
import dayjs from 'dayjs';
import isToday from 'dayjs/plugin/isToday';
import { ReturnModal } from '../components/return/ReturnModal';

dayjs.extend(isToday);

const parseUtcDate = (dateStr: string) => {
    if (!dateStr) return null;
    return dayjs(dateStr.endsWith('Z') || dateStr.includes('+') ? dateStr : dateStr + 'Z');
};

const STATIC_BASE = '/api/v1';

const getImageUrl = (url?: string, type: 'thumb' | 'medium' | 'full' = 'thumb'): string => {
    if (!url) return '';
    let cleanUrl = url.trim();

    if (cleanUrl.includes('res.cloudinary.com')) {
        if (cleanUrl.startsWith(STATIC_BASE)) {
            cleanUrl = cleanUrl.replace(STATIC_BASE, '');
        }
        if (type !== 'full') {
            const transform = type === 'thumb' ? 'w_80,h_80,c_fill,q_auto,f_auto' : 'w_400,c_limit,q_auto,f_auto';
            return cleanUrl.replace('/upload/', `/upload/${transform}/`);
        }
        return cleanUrl;
    }

    if (!cleanUrl.startsWith('http')) return `${STATIC_BASE}${cleanUrl}`;
    return cleanUrl;
};

interface RequestData {
    _id: string;
    device_id: string;
    borrow_date: string;
    status: string;
    return_date?: string;
    device_name?: string;
    user_id: string;
    user_full_name?: string;
    user_identity_id?: string;
    user_avatar_url?: string;
    user_student_class?: string;
    user_major?: string;
    user_faculty?: string;
    user_user_type?: string;
    is_priority?: boolean;
    expected_return_date?: string;
    actual_return_date?: string;
    return_images?: string[];
    group_id?: string;
    notes?: string;
}

interface Device {
    _id: string;
    name: string;
    code?: string;
    image_urls?: string[];
}

type GroupedRequest = RequestData & { devices: RequestData[]; ids: string[] };

const Return: React.FC = () => {
    const queryClient = useQueryClient();
    const { user } = useAuthStore();
    const screens = Grid.useBreakpoint();

    const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
    const [selectedToReturn, setSelectedToReturn] = useState<GroupedRequest[]>([]);
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

    const [searchText, setSearchText] = useState('');
    const [dateRange, setDateRange] = useState<any>(null);
    const [filterCategory, setFilterCategory] = useState<'all' | 'overdue' | 'today' | 'bundle'>('all');

    const [currentPage1, setCurrentPage1] = useState(1);
    const [currentPage2, setCurrentPage2] = useState(1);
    const pageSize = 10;

    const isAdminOrManagement = user?.role === 'Admin' || user?.role === 'Management' || user?.role === 'Manager';

    // Fetch all devices for name/image mapping
    const { data: devices } = useQuery({
        queryKey: ['devices'],
        queryFn: async () => {
            const res = await api.get<Device[]>('devices/');
            return Array.isArray(res.data) ? res.data : [];
        },
    });

    const deviceMap = useMemo(() => {
        const map: Record<string, Device> = {};
        (Array.isArray(devices) ? devices : []).forEach(d => {
            map[d._id] = d;
        });
        return map;
    }, [devices]);

    // Fetch all borrow requests
    const { data: requests, isLoading } = useQuery({
        queryKey: ['borrows'],
        queryFn: async () => {
            const res = await api.get<RequestData[]>('borrow/');
            return Array.isArray(res.data) ? res.data : [];
        },
    });

    // Group requests by group_id
    const groupedRequests = useMemo(() => {
        if (!requests) return [];
        const groups: Record<string, GroupedRequest> = {};
        const singles: GroupedRequest[] = [];

        requests.forEach(r => {
            if (r.group_id) {
                if (!groups[r.group_id]) {
                    groups[r.group_id] = {
                        ...r,
                        devices: [r],
                        ids: [r._id],
                    };
                } else {
                    groups[r.group_id].devices.push(r);
                    groups[r.group_id].ids.push(r._id);
                }
            } else {
                singles.push({ ...r, devices: [r], ids: [r._id] });
            }
        });

        return [...Object.values(groups), ...singles].sort(
            (a, b) => new Date(b.borrow_date).getTime() - new Date(a.borrow_date).getTime()
        );
    }, [requests]);

    // Active requests (CheckedOut or Overdue)
    const allActiveRequests = useMemo(() => {
        return groupedRequests.filter(r => r.status === 'CheckedOut' || r.status === 'Overdue');
    }, [groupedRequests]);

    // Current user's active requests
    const myActiveRequests = useMemo(() => {
        if (!user?._id) return [];
        return allActiveRequests.filter(r => r.user_id === user._id);
    }, [allActiveRequests, user?._id]);

    // History (Returned)
    const allHistoryRequests = useMemo(() => {
        return groupedRequests.filter(r => r.status === 'Returned');
    }, [groupedRequests]);

    // Calculate quick metrics
    const metrics = useMemo(() => {
        const now = dayjs();
        let totalActive = 0;
        let overdueCount = 0;
        let todayDueCount = 0;

        allActiveRequests.forEach(r => {
            const itemCount = r.devices?.length || 1;
            totalActive += itemCount;

            if (r.status === 'Overdue') {
                overdueCount += itemCount;
            } else if (r.expected_return_date) {
                const exp = parseUtcDate(r.expected_return_date);
                if (exp) {
                    if (exp.isBefore(now, 'day')) {
                        overdueCount += itemCount;
                    } else if (exp.isToday()) {
                        todayDueCount += itemCount;
                    }
                }
            }
        });

        return {
            totalActive,
            overdueCount,
            todayDueCount,
            returnedCount: allHistoryRequests.reduce((sum, r) => sum + (r.devices?.length || 1), 0),
        };
    }, [allActiveRequests, allHistoryRequests]);

    // Filter active requests by search, date range, and quick filter chip
    const filteredActiveRequests = useMemo(() => {
        const searchLower = searchText.trim().toLowerCase();
        const now = dayjs();

        return allActiveRequests.filter(r => {
            // Search text match
            if (searchLower) {
                const matchUser =
                    r.user_full_name?.toLowerCase().includes(searchLower) ||
                    r.user_identity_id?.toLowerCase().includes(searchLower);
                const matchDevice = r.devices?.some(d => {
                    const dev = deviceMap[d.device_id];
                    return (
                        dev?.name?.toLowerCase().includes(searchLower) ||
                        dev?.code?.toLowerCase().includes(searchLower)
                    );
                });
                if (!matchUser && !matchDevice) return false;
            }

            // Date range match
            if (dateRange && dateRange[0] && dateRange[1]) {
                const borrowTime = new Date(r.borrow_date).getTime();
                const start = dateRange[0].startOf('day').valueOf();
                const end = dateRange[1].endOf('day').valueOf();
                if (borrowTime < start || borrowTime > end) return false;
            }

            // Quick filter chips
            if (filterCategory === 'overdue') {
                if (r.status !== 'Overdue') {
                    const exp = r.expected_return_date ? parseUtcDate(r.expected_return_date) : null;
                    if (!exp || !exp.isBefore(now, 'day')) return false;
                }
            } else if (filterCategory === 'today') {
                const exp = r.expected_return_date ? parseUtcDate(r.expected_return_date) : null;
                if (!exp || !exp.isToday()) return false;
            } else if (filterCategory === 'bundle') {
                if ((r.devices?.length || 1) <= 1) return false;
            }

            return true;
        });
    }, [allActiveRequests, searchText, dateRange, filterCategory, deviceMap]);

    // Filter history requests
    const filteredHistoryRequests = useMemo(() => {
        const searchLower = searchText.trim().toLowerCase();

        return allHistoryRequests.filter(r => {
            if (searchLower) {
                const matchUser =
                    r.user_full_name?.toLowerCase().includes(searchLower) ||
                    r.user_identity_id?.toLowerCase().includes(searchLower);
                const matchDevice = r.devices?.some(d => {
                    const dev = deviceMap[d.device_id];
                    return (
                        dev?.name?.toLowerCase().includes(searchLower) ||
                        dev?.code?.toLowerCase().includes(searchLower)
                    );
                });
                if (!matchUser && !matchDevice) return false;
            }

            if (dateRange && dateRange[0] && dateRange[1]) {
                const borrowTime = new Date(r.borrow_date).getTime();
                const start = dateRange[0].startOf('day').valueOf();
                const end = dateRange[1].endOf('day').valueOf();
                if (borrowTime < start || borrowTime > end) return false;
            }

            return true;
        });
    }, [allHistoryRequests, searchText, dateRange, deviceMap]);

    // Open Return Modal for specific item
    const openReturnForItem = (record: GroupedRequest) => {
        setSelectedToReturn([record]);
        setIsReturnModalOpen(true);
    };

    // Open Return Modal for all selected items
    const openReturnForSelected = () => {
        const selected = allActiveRequests.filter(r =>
            selectedRowKeys.includes(r.group_id || r._id)
        );
        if (selected.length === 0) return;
        setSelectedToReturn(selected);
        setIsReturnModalOpen(true);
    };

    // Open Return Modal for ALL current user's items
    const openReturnForAllMyItems = () => {
        if (myActiveRequests.length === 0) return;
        setSelectedToReturn(myActiveRequests);
        setIsReturnModalOpen(true);
    };

    // Success callback after return
    const handleReturnSuccess = () => {
        setSelectedRowKeys([]);
        setSelectedToReturn([]);
        queryClient.invalidateQueries({ queryKey: ['borrows'] });
        queryClient.invalidateQueries({ queryKey: ['devices'] });
        queryClient.invalidateQueries({ queryKey: ['analytics'] });
    };

    // Table columns for desktop
    const columns: TableColumnsType<GroupedRequest> = [
        ...(isAdminOrManagement
            ? [
                  {
                      title: 'Người Mượn',
                      key: 'user',
                      width: 230,
                      render: (_: any, record: GroupedRequest) => {
                          const isTtdpt = record.user_major?.toLowerCase().includes('truyền thông') ||
                              record.user_major?.toLowerCase().includes('ttđpt') ||
                              record.user_major?.toLowerCase().includes('ttdpt');
                          const isGv = record.user_user_type?.toLowerCase().includes('giảng') ||
                              record.user_user_type?.toLowerCase().includes('gv');
                          const isPriority = record.is_priority || isTtdpt || isGv;

                          return (
                              <div className="flex items-center gap-2.5">
                                  <Avatar
                                      src={record.user_avatar_url}
                                      className="bg-zinc-800 text-white shrink-0 font-semibold"
                                      size={34}
                                  >
                                      {record.user_full_name?.charAt(0) || 'U'}
                                  </Avatar>
                                  <div className="flex flex-col min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                          <div className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm truncate">
                                              {record.user_full_name || 'N/A'}
                                          </div>
                                          {isTtdpt && (
                                              <Tag color="purple" className="text-[10px] px-1 py-0 m-0">⭐ TTĐPT</Tag>
                                          )}
                                          {isGv && (
                                              <Tag color="gold" className="text-[10px] px-1 py-0 m-0">🎓 Giảng Viên</Tag>
                                          )}
                                          {!isTtdpt && !isGv && isPriority && (
                                              <Tag color="blue" className="text-[10px] px-1 py-0 m-0">⭐ Ưu tiên</Tag>
                                          )}
                                      </div>
                                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                                          {record.user_identity_id && (
                                              <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold">{record.user_identity_id}</span>
                                          )}
                                          {record.user_student_class && (
                                              <span>• {record.user_student_class}</span>
                                          )}
                                          {record.user_major && (
                                              <span className="truncate">• {record.user_major}</span>
                                          )}
                                      </div>
                                  </div>
                              </div>
                          );
                      },
                  },
              ]
            : []),
        {
            title: 'Thiết Bị Mượn',
            key: 'device_info',
            render: (_, record) => (
                <div className="space-y-1.5 py-1">
                    {record.devices.map(d => {
                        const device = deviceMap[d.device_id];
                        const imageUrl = device?.image_urls?.[0];
                        return (
                            <div key={d._id} className="flex items-center gap-2.5">
                                {imageUrl ? (
                                    <img
                                        src={getImageUrl(imageUrl, 'thumb')}
                                        alt="device"
                                        className="w-8 h-8 rounded-lg object-cover bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0"
                                    />
                                ) : (
                                    <div className="w-8 h-8 rounded-lg bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 shrink-0 text-xs font-mono">
                                        RP
                                    </div>
                                )}
                                <div className="min-w-0">
                                    <div className="font-medium text-xs text-zinc-900 dark:text-zinc-100 truncate">
                                        {device?.name || 'Thiết bị'}
                                    </div>
                                    <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                        {device?.code || 'Chưa gán mã'}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                    {record.devices.length > 1 && (
                        <div className="text-[11px] font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-full border border-blue-200 dark:border-blue-900">
                            <Layers className="w-3 h-3" /> Gói {record.devices.length} món
                        </div>
                    )}
                </div>
            ),
        },
        {
            title: 'Ngày Mượn',
            dataIndex: 'borrow_date',
            key: 'borrow_date',
            width: 130,
            render: (date: string) => (
                <span className="text-xs text-zinc-600 dark:text-zinc-300 font-mono">
                    {parseUtcDate(date)?.format('DD/MM/YYYY') || '-'}
                </span>
            ),
        },
        {
            title: 'Hạn Trả',
            dataIndex: 'expected_return_date',
            key: 'expected_return_date',
            width: 140,
            render: (date: string, record) => {
                if (!date) return <span className="text-xs text-zinc-400">-</span>;
                const exp = parseUtcDate(date);
                const isOver = record.status === 'Overdue' || (exp && exp.isBefore(dayjs(), 'day'));
                const isDueToday = exp && exp.isToday();

                return (
                    <div>
                        <div className={`text-xs font-mono font-medium ${isOver ? 'text-rose-600 dark:text-rose-400' : isDueToday ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-700 dark:text-zinc-300'}`}>
                            {exp?.format('DD/MM/YYYY')}
                        </div>
                        {isOver && (
                            <span className="inline-block mt-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-1.5 py-0.2 rounded">
                                Quá hạn
                            </span>
                        )}
                        {isDueToday && (
                            <span className="inline-block mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 px-1.5 py-0.2 rounded">
                                Hạn hôm nay
                            </span>
                        )}
                    </div>
                );
            },
        },
        {
            title: 'Trạng Thái',
            dataIndex: 'status',
            key: 'status',
            width: 120,
            render: (status: string) => {
                if (status === 'Overdue') {
                    return <Tag color="error">Quá Hạn</Tag>;
                }
                return <Tag color="processing">Đang Mượn</Tag>;
            },
        },
        {
            title: 'Hành Động',
            key: 'action',
            width: 130,
            render: (_, record) => (
                <Button
                    type="primary"
                    size="small"
                    className="bg-blue-600 hover:bg-blue-500 font-medium flex items-center gap-1 shadow-sm"
                    onClick={() => openReturnForItem(record)}
                >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Trả Thiết Bị
                </Button>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
                        Quản Lý Trả Thiết Bị
                        <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300">
                            Kho Lab
                        </span>
                    </h1>
                    <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                        Kiểm tra tình trạng thiết bị khi hoàn trả và lưu minh chứng nhanh chóng
                    </p>
                </div>

                {/* Quick Action Button for User */}
                {myActiveRequests.length > 0 && (
                    <Button
                        type="primary"
                        className="bg-emerald-600 hover:bg-emerald-500 font-medium flex items-center gap-2 h-10 px-4 rounded-xl shadow-md shadow-emerald-600/20"
                        onClick={openReturnForAllMyItems}
                    >
                        <RotateCcw className="w-4 h-4" />
                        Trả Nhanh Tất Cả Thiết Bị Của Bạn ({myActiveRequests.reduce((sum, r) => sum + (r.devices?.length || 1), 0)})
                    </Button>
                )}
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 shadow-sm flex items-center justify-between">
                    <div>
                        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Đang Mượn Trong Kho</div>
                        <div className="text-xl sm:text-2xl font-bold text-zinc-900 dark:text-white mt-1">
                            {metrics.totalActive} <span className="text-xs font-normal text-zinc-500">món</span>
                        </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400 flex items-center justify-center">
                        <PackageCheck className="w-5 h-5" />
                    </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 shadow-sm flex items-center justify-between">
                    <div>
                        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Hạn Trả Hôm Nay</div>
                        <div className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                            {metrics.todayDueCount} <span className="text-xs font-normal text-zinc-500">món</span>
                        </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400 flex items-center justify-center">
                        <Clock className="w-5 h-5" />
                    </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 shadow-sm flex items-center justify-between">
                    <div>
                        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Đã Quá Hạn Trả</div>
                        <div className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">
                            {metrics.overdueCount} <span className="text-xs font-normal text-zinc-500">món</span>
                        </div>
                    </div>
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${metrics.overdueCount > 0 ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400 ring-2 ring-rose-500/20 animate-pulse' : 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800'}`}>
                        <AlertTriangle className="w-5 h-5" />
                    </div>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 shadow-sm flex items-center justify-between">
                    <div>
                        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Đã Hoàn Tất Trả</div>
                        <div className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                            {metrics.returnedCount} <span className="text-xs font-normal text-zinc-500">phiên</span>
                        </div>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400 flex items-center justify-center">
                        <ShieldCheck className="w-5 h-5" />
                    </div>
                </div>
            </div>

            {/* PERSONAL ACTIVE BORROWS HUB (For All Users) */}
            {myActiveRequests.length > 0 ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-blue-50/80 via-white to-blue-50/30 dark:from-blue-950/30 dark:via-zinc-900 dark:to-zinc-900 border border-blue-200/80 dark:border-blue-900/40 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-sm">
                                <Sparkles className="w-4 h-4" />
                            </div>
                            <div>
                                <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                                    Thiết bị bạn đang giữ cần hoàn trả
                                </h3>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                                    Bạn có {myActiveRequests.length} phiếu mượn đang hoạt động. Nhấn "Trả Ngay" để hoàn tất nhanh!
                                </p>
                            </div>
                        </div>
                        <Button
                            type="primary"
                            size="small"
                            className="bg-blue-600 hover:bg-blue-500 font-semibold"
                            onClick={openReturnForAllMyItems}
                        >
                            Trả tất cả ({myActiveRequests.length} phiếu)
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {myActiveRequests.map(req => {
                            const isOver =
                                req.status === 'Overdue' ||
                                (req.expected_return_date &&
                                    parseUtcDate(req.expected_return_date)?.isBefore(dayjs(), 'day'));
                            const isDueToday =
                                req.expected_return_date &&
                                parseUtcDate(req.expected_return_date)?.isToday();

                            return (
                                <div
                                    key={req.group_id || req._id}
                                    className={`p-3.5 rounded-xl border bg-white dark:bg-zinc-900 transition hover:shadow-md flex flex-col justify-between ${
                                        isOver
                                            ? 'border-rose-300 dark:border-rose-900/60 ring-1 ring-rose-500/20'
                                            : 'border-zinc-200/80 dark:border-zinc-800'
                                    }`}
                                >
                                    <div>
                                        <div className="flex items-start justify-between gap-2 mb-2">
                                            <span className="text-[11px] font-semibold font-mono text-zinc-500 dark:text-zinc-400">
                                                Mượn: {parseUtcDate(req.borrow_date)?.format('DD/MM/YYYY')}
                                            </span>
                                            {isOver ? (
                                                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-900">
                                                    ⚠️ Quá hạn
                                                </span>
                                            ) : isDueToday ? (
                                                <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-900">
                                                    ⏰ Hạn hôm nay
                                                </span>
                                            ) : (
                                                <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-full">
                                                    Đang mượn
                                                </span>
                                            )}
                                        </div>

                                        <div className="space-y-1.5 mb-3">
                                            {req.devices.map(d => {
                                                const dev = deviceMap[d.device_id];
                                                const img = dev?.image_urls?.[0];
                                                return (
                                                    <div key={d._id} className="flex items-center gap-2">
                                                        {img ? (
                                                            <img
                                                                src={getImageUrl(img, 'thumb')}
                                                                alt={dev?.name}
                                                                className="w-7 h-7 rounded-md object-cover bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
                                                            />
                                                        ) : (
                                                            <div className="w-7 h-7 rounded-md bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-[10px] font-mono">
                                                                RP
                                                            </div>
                                                        )}
                                                        <div className="min-w-0 flex-1">
                                                            <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                                                {dev?.name || 'Thiết bị'}
                                                            </div>
                                                            <div className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">
                                                                {dev?.code || 'N/A'}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between">
                                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                            Hạn trả: <span className="font-semibold text-zinc-700 dark:text-zinc-200">{parseUtcDate(req.expected_return_date || '')?.format('DD/MM/YYYY') || '-'}</span>
                                        </div>
                                        <Button
                                            type="primary"
                                            size="small"
                                            className="bg-emerald-600 hover:bg-emerald-500 text-xs font-medium"
                                            onClick={() => openReturnForItem(req)}
                                        >
                                            Trả ngay
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : null}

            {/* Main Tabs Card */}
            <Card variant="borderless" className="shadow-sm rounded-2xl overflow-hidden">
                {/* Search & Filter Header */}
                <div className="space-y-3 mb-5">
                    {/* Filter chips */}
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1">
                            Lọc nhanh:
                        </span>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'all'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            Tất cả ({allActiveRequests.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('overdue')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'overdue'
                                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            ⚠️ Quá hạn ({metrics.overdueCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('today')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'today'
                                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            ⏰ Hạn hôm nay ({metrics.todayDueCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('bundle')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'bundle'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            📦 Gói nhiều máy
                        </button>
                    </div>

                    {/* Search & Date Controls */}
                    <div className="flex flex-col sm:flex-row gap-3">
                        <Input
                            placeholder="Tìm theo Tên người mượn, MSSV, Tên thiết bị hoặc Mã máy..."
                            prefix={<SearchOutlined className="text-zinc-400" />}
                            allowClear
                            value={searchText}
                            onChange={e => setSearchText(e.target.value)}
                            className="flex-1"
                        />
                        <DatePicker.RangePicker
                            onChange={setDateRange}
                            placeholder={['Từ ngày', 'Đến ngày']}
                            className="sm:w-64"
                        />
                        {(searchText || dateRange || filterCategory !== 'all') && (
                            <Button
                                icon={<FilterOutlined />}
                                onClick={() => {
                                    setSearchText('');
                                    setDateRange(null);
                                    setFilterCategory('all');
                                }}
                            >
                                Đặt lại
                            </Button>
                        )}
                    </div>

                    {/* Batch Selection Sticky Bar */}
                    {selectedRowKeys.length > 0 && (
                        <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-300">
                                <CheckOutlined className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                Đã chọn {selectedRowKeys.length} phiếu mượn
                            </div>
                            <div className="flex items-center gap-2">
                                <Button size="small" onClick={() => setSelectedRowKeys([])}>
                                    Bỏ chọn
                                </Button>
                                <Button
                                    type="primary"
                                    size="small"
                                    className="bg-blue-600 hover:bg-blue-500 font-semibold"
                                    onClick={openReturnForSelected}
                                >
                                    Trả Hàng Loạt ({selectedRowKeys.length})
                                </Button>
                            </div>
                        </div>
                    )}
                </div>

                {/* Tabs */}
                <Tabs
                    defaultActiveKey="1"
                    items={[
                        {
                            key: '1',
                            label: (
                                <span className="flex items-center gap-2">
                                    <ClockCircleOutlined />
                                    Chờ Hoàn Trả ({filteredActiveRequests.length})
                                </span>
                            ),
                            children: (
                                <>
                                    {screens.md ? (
                                        <Table
                                            rowSelection={{
                                                selectedRowKeys,
                                                onChange: keys => setSelectedRowKeys(keys),
                                            }}
                                            columns={columns}
                                            dataSource={filteredActiveRequests}
                                            rowKey={r => r.group_id || r._id}
                                            loading={isLoading}
                                            pagination={{ pageSize: 10 }}
                                            scroll={{ x: 800 }}
                                        />
                                    ) : (
                                        /* Mobile Cards View */
                                        <div className="space-y-3">
                                            {filteredActiveRequests
                                                .slice((currentPage1 - 1) * pageSize, currentPage1 * pageSize)
                                                .map(item => {
                                                    const isSelected = selectedRowKeys.includes(item.group_id || item._id);
                                                    const isOver =
                                                        item.status === 'Overdue' ||
                                                        (item.expected_return_date &&
                                                            parseUtcDate(item.expected_return_date)?.isBefore(dayjs(), 'day'));

                                                    return (
                                                        <div
                                                            key={item.group_id || item._id}
                                                            className={`p-3.5 rounded-xl border bg-white dark:bg-zinc-900/70 transition ${
                                                                isSelected
                                                                    ? 'border-blue-600 ring-2 ring-blue-500/20'
                                                                    : 'border-zinc-200/80 dark:border-zinc-800'
                                                            }`}
                                                        >
                                                            <div className="flex items-start justify-between mb-2">
                                                                <div className="flex items-center gap-2">
                                                                    <Avatar
                                                                        src={item.user_avatar_url}
                                                                        size="small"
                                                                        className="bg-zinc-800 text-white shrink-0 font-semibold"
                                                                    >
                                                                        {item.user_full_name?.charAt(0) || 'U'}
                                                                    </Avatar>
                                                                    <div>
                                                                        <div className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1 flex-wrap">
                                                                            <span>{item.user_full_name || 'Người mượn'}</span>
                                                                            {item.is_priority && <Tag color="purple" className="text-[9px] px-1 py-0 m-0">⭐ Ưu tiên</Tag>}
                                                                        </div>
                                                                        <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                                                                            {item.user_identity_id || 'N/A'} {item.user_student_class ? `• ${item.user_student_class}` : ''}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                {isOver ? (
                                                                    <Tag color="error">Quá Hạn</Tag>
                                                                ) : (
                                                                    <Tag color="processing">Đang Mượn</Tag>
                                                                )}
                                                            </div>

                                                            {/* Devices preview */}
                                                            <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/80 mb-3 space-y-1">
                                                                {item.devices.map(d => {
                                                                    const dev = deviceMap[d.device_id];
                                                                    return (
                                                                        <div key={d._id} className="flex justify-between text-xs items-center">
                                                                            <span className="text-zinc-800 dark:text-zinc-200 truncate">
                                                                                • {dev?.name || 'Thiết bị'}
                                                                            </span>
                                                                            <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-mono shrink-0 ml-2">
                                                                                ({dev?.code || 'N/A'})
                                                                            </span>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>

                                                            {/* Dates and Action */}
                                                            <div className="flex items-center justify-between pt-2 border-t border-zinc-100 dark:border-zinc-800">
                                                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono">
                                                                    Hạn: {parseUtcDate(item.expected_return_date || '')?.format('DD/MM/YYYY') || '-'}
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    <Button
                                                                        size="small"
                                                                        onClick={() => {
                                                                            const key = item.group_id || item._id;
                                                                            setSelectedRowKeys(prev =>
                                                                                prev.includes(key)
                                                                                    ? prev.filter(k => k !== key)
                                                                                    : [...prev, key]
                                                                            );
                                                                        }}
                                                                    >
                                                                        {isSelected ? 'Bỏ chọn' : 'Chọn'}
                                                                    </Button>
                                                                    <Button
                                                                        type="primary"
                                                                        size="small"
                                                                        className="bg-blue-600 hover:bg-blue-500 font-medium"
                                                                        onClick={() => openReturnForItem(item)}
                                                                    >
                                                                        Trả
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                            {filteredActiveRequests.length > pageSize && (
                                                <div className="flex justify-center mt-4 mb-2">
                                                    <Pagination
                                                        current={currentPage1}
                                                        total={filteredActiveRequests.length}
                                                        pageSize={pageSize}
                                                        onChange={page => setCurrentPage1(page)}
                                                        size="small"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </>
                            ),
                        },
                        {
                            key: '2',
                            label: (
                                <span className="flex items-center gap-2">
                                    <CheckCircleOutlined />
                                    Lịch Sử Hoàn Trả ({filteredHistoryRequests.length})
                                </span>
                            ),
                            children: (
                                <>
                                    {screens.md ? (
                                        <Table
                                            columns={[
                                                ...columns.filter(c => c.key !== 'action' && c.key !== 'status'),
                                                {
                                                    title: 'Thời Gian Trả Thực Tế',
                                                    dataIndex: 'actual_return_date',
                                                    key: 'actual_return_date',
                                                    render: (date: string) =>
                                                        date ? parseUtcDate(date)?.format('DD/MM/YYYY HH:mm') : '-',
                                                },
                                                {
                                                    title: 'Ảnh Minh Chứng',
                                                    key: 'images',
                                                    render: (_, record) => (
                                                        <div className="flex gap-1.5 flex-wrap">
                                                            {record.return_images && record.return_images.length > 0 ? (
                                                                record.return_images.map((img: string, idx: number) => (
                                                                    <Image
                                                                        key={idx}
                                                                        src={getImageUrl(img, 'thumb')}
                                                                        alt="proof"
                                                                        style={{
                                                                            width: 40,
                                                                            height: 40,
                                                                            objectFit: 'cover',
                                                                            borderRadius: 6,
                                                                        }}
                                                                        preview={{ mask: <span style={{ fontSize: 10 }}>Xem</span> }}
                                                                    />
                                                                ))
                                                            ) : (
                                                                <span className="text-xs text-zinc-400">Không có ảnh</span>
                                                            )}
                                                        </div>
                                                    ),
                                                },
                                                {
                                                    title: 'Ghi Chú',
                                                    dataIndex: 'notes',
                                                    key: 'notes',
                                                    render: (notes: string) => (
                                                        <span className="text-xs text-zinc-600 dark:text-zinc-300">
                                                            {notes || '-'}
                                                        </span>
                                                    ),
                                                },
                                            ]}
                                            dataSource={filteredHistoryRequests}
                                            rowKey={r => r.group_id || r._id}
                                            loading={isLoading}
                                            pagination={{ pageSize: 10 }}
                                            scroll={{ x: 800 }}
                                        />
                                    ) : (
                                        /* Mobile History Cards */
                                        <div className="space-y-3">
                                            {filteredHistoryRequests
                                                .slice((currentPage2 - 1) * pageSize, currentPage2 * pageSize)
                                                .map(item => (
                                                    <div
                                                        key={item.group_id || item._id}
                                                        className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/60"
                                                    >
                                                        <div className="flex justify-between items-start mb-2">
                                                            <div className="flex items-center gap-2">
                                                                <Avatar
                                                                    src={item.user_avatar_url}
                                                                    size="small"
                                                                    className="bg-zinc-800 text-white shrink-0 font-semibold"
                                                                >
                                                                    {item.user_full_name?.charAt(0) || 'U'}
                                                                </Avatar>
                                                                <div>
                                                                    <div className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 flex items-center gap-1 flex-wrap">
                                                                        <span>{item.user_full_name || 'Người mượn'}</span>
                                                                        {item.is_priority && <Tag color="purple" className="text-[9px] px-1 py-0 m-0">⭐ Ưu tiên</Tag>}
                                                                    </div>
                                                                    <div className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                                                                        {item.user_identity_id || 'N/A'} {item.user_student_class ? `• ${item.user_student_class}` : ''}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <Tag color="success">Đã Trả</Tag>
                                                        </div>

                                                        <div className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/80 mb-2 space-y-1">
                                                            {item.devices.map(d => {
                                                                const dev = deviceMap[d.device_id];
                                                                return (
                                                                    <div key={d._id} className="flex justify-between text-xs items-center">
                                                                        <span className="text-zinc-800 dark:text-zinc-200 truncate">
                                                                            • {dev?.name || 'Thiết bị'}
                                                                        </span>
                                                                        <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-mono shrink-0 ml-2">
                                                                            ({dev?.code || 'N/A'})
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>

                                                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono mb-2">
                                                            Trả: {item.actual_return_date ? parseUtcDate(item.actual_return_date)?.format('DD/MM/YYYY HH:mm') : '-'}
                                                        </div>

                                                        {item.return_images && item.return_images.length > 0 && (
                                                            <div className="flex gap-2 overflow-x-auto py-1">
                                                                <Image.PreviewGroup>
                                                                    {item.return_images.map((img: string, idx: number) => (
                                                                        <Image
                                                                            key={idx}
                                                                            src={getImageUrl(img, 'thumb')}
                                                                            alt="proof"
                                                                            style={{
                                                                                width: 48,
                                                                                height: 48,
                                                                                objectFit: 'cover',
                                                                                borderRadius: 6,
                                                                            }}
                                                                        />
                                                                    ))}
                                                                </Image.PreviewGroup>
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}

                                            {filteredHistoryRequests.length > pageSize && (
                                                <div className="flex justify-center mt-4 mb-2">
                                                    <Pagination
                                                        current={currentPage2}
                                                        total={filteredHistoryRequests.length}
                                                        pageSize={pageSize}
                                                        onChange={page => setCurrentPage2(page)}
                                                        size="small"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </>
                            ),
                        },
                    ]}
                />
            </Card>

            {/* Smart Return Modal */}
            <ReturnModal
                open={isReturnModalOpen}
                onClose={() => setIsReturnModalOpen(false)}
                onSuccess={handleReturnSuccess}
                requestsToReturn={selectedToReturn}
                deviceMap={deviceMap}
            />
        </div>
    );
};

export default Return;
