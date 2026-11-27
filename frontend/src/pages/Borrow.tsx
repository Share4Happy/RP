import React, { useState } from 'react';
import { Tabs, Table, Tag, Button, Card, Typography, Modal, Input, Upload, App, Space, DatePicker, Select, Tooltip, Row, Col, Pagination, Grid, Avatar } from 'antd';
import type { TableColumnsType, UploadFile } from 'antd';
import { PlusOutlined, HistoryOutlined, SyncOutlined, QrcodeOutlined, CameraOutlined, CheckOutlined, CloseOutlined, SearchOutlined, FilterOutlined, FileExcelOutlined, BellOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';
import dayjs from 'dayjs';
import { BorrowWizardModal } from '../components/borrow/BorrowWizardModal';
import { ManagerCancelModal } from '../components/borrow/ManagerCancelModal';

const { Title } = Typography;

interface RequestData {
    _id: string;
    device_id: string;
    borrow_date: string;
    status: string;
    return_date?: string;
    device_name?: string;
    return_images?: string[];
    proof_checkin?: string;
    proof_checkout?: string;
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
    group_id?: string;
    quantity?: number;
    cancellation_reason?: string;
}


interface Device {
    _id: string;
    name: string;
    code?: string;
    status: string;
    image_urls?: string[];
    quantity: number;
    available_quantity?: number;
}



const Borrow: React.FC = () => {
    const { message } = App.useApp();
    const queryClient = useQueryClient();
    const { user } = useAuthStore();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [actionType, setActionType] = useState<'checkout' | 'return' | 'create' | 'bulk_checkout'>('checkout');
    const screens = Grid.useBreakpoint();
    const [currentPage1, setCurrentPage1] = useState(1);
    const [currentPage2, setCurrentPage2] = useState(1);
    const pageSize = 10;

    const [deviceCode, setDeviceCode] = useState('');
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [dateRange, setDateRange] = useState<any>(null);
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
    const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
    const [selectedToCancel, setSelectedToCancel] = useState<any[]>([]);

    // Bulk Checkout Mutation
    const bulkCheckoutMutation = useMutation({
        mutationFn: async (payload: any) => {
            return await api.post('borrow/checkout/bulk/', payload);
        },
        onSuccess: () => {
            message.success('Nhận thiết bị hàng loạt thành công! Email xác nhận đã được gửi.');
            setIsModalOpen(false);
            setDeviceCode('');
            setSelectedRowKeys([]);
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
        },
        onError: (err: any) => {
            message.error(err.response?.data?.detail || 'Thao tác thất bại');
        }
    });

    // Bulk Approve Mutation
    const bulkApproveMutation = useMutation({
        mutationFn: async (ids: React.Key[]) => {
            return await api.put('borrow/approve/bulk/', { ids });
        },
        onSuccess: () => {
            message.success('Duyệt hàng loạt thành công! Email đã được gửi.');
            setSelectedRowKeys([]);
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
            queryClient.invalidateQueries({ queryKey: ['devices'] });
        },
        onError: (err: any) => {
            message.error(err.response?.data?.detail || 'Thao tác thất bại');
        }
    });

    // Reject Mutation
    const rejectMutation = useMutation({
        mutationFn: async (id: string) => {
            return await api.put(`borrow/${id}/reject/`);
        },
        onSuccess: () => {
            message.success('Đã từ chối yêu cầu.');
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
        },
        onError: (err: any) => {
            message.error(err.response?.data?.detail || 'Thao tác thất bại');
        }
    });



    const bulkCancelMutation = useMutation({
        mutationFn: async (ids: string[]) => {
            return await api.post('borrow/cancel/bulk/', { ids });
        },
        onSuccess: () => {
            message.success('Đã hủy nhóm yêu cầu nhanh chóng.');
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
        },
        onError: (err: any) => {
            message.error(err.response?.data?.detail || 'Thao tác thất bại');
        }
    });

    const remindMutation = useMutation({
        mutationFn: async ({ ids, force = false }: { ids: string[], force?: boolean }) => {
            return await api.post('borrow/remind/bulk/', { ids, force });
        },
        onSuccess: () => {
            message.success('Đã gửi thông báo nhắc nhở.');
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
        },
        onError: (err: any, variables) => {
            if (err.response?.status === 409) {
                Modal.confirm({
                    title: 'Xác nhận',
                    content: err.response.data.detail || 'Đã nhắc nhở trong 24h qua. Bạn có chắc chắn muốn tiếp tục gửi?',
                    onOk: () => {
                        remindMutation.mutate({ ids: variables.ids, force: true });
                    }
                });
            } else {
                message.error(err.response?.data?.detail || 'Gửi nhắc nhở thất bại');
            }
        }
    });


    // Fetch all devices for name mapping
    const { data: devices } = useQuery({
        queryKey: ['devices'],
        queryFn: async () => {
            const res = await api.get<Device[]>('devices/');
            return Array.isArray(res.data) ? res.data : [];
        }
    });

    const deviceMap = React.useMemo(() => {
        const map: Record<string, Device> = {};
        (Array.isArray(devices) ? devices : []).forEach(d => map[d._id] = d);
        return map;
    }, [devices]);

    // Fetch requests
    const { data: requests, isLoading } = useQuery({
        queryKey: ['borrows'],
        queryFn: async () => {
            const res = await api.get<RequestData[]>('borrow/');
            return Array.isArray(res.data) ? res.data : [];
        }
    });

    const handleSubmit = async () => {
        if (actionType === 'create') return;
        if (actionType !== 'bulk_checkout') return;

        setLoading(true);

        let location = '';
        try {
            const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject);
            });
            location = `${pos.coords.latitude},${pos.coords.longitude}`;
        } catch (e) {
            console.warn('Location denied');
        }

        const payload: any = {};
        payload.checkin_location = location;
        payload.proof_checkin = "BATCH_CHECKOUT";

        bulkCheckoutMutation.mutate({
            ids: selectedRowKeys,
            proof_checkin: payload.proof_checkin,
            checkin_location: payload.checkin_location
        });

        setLoading(false);
    };

    const isAdminOrManagement = user?.role === 'Admin' || user?.role === 'Management' || user?.role === 'Manager';
    const [exportMonth, setExportMonth] = useState<dayjs.Dayjs | null>(dayjs());

    const handleExport = async () => {
        if (!exportMonth) {
            message.warning('Vui lòng chọn tháng cần xuất báo cáo');
            return;
        }
        
        try {
            const month = exportMonth.month() + 1;
            const year = exportMonth.year();
            
            const response = await api.get(`/analytics/export/borrows?month=${month}&year=${year}`, {
                responseType: 'blob'
            });
            
            const blob = new Blob([response.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `bao_cao_muon_T${month}_${year}.xlsx`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
            message.success('Xuất báo cáo thành công');
        } catch (error) {
            console.error('Export error:', error);
            message.error('Lỗi khi xuất báo cáo');
        }
    };

    const filteredRequests = (Array.isArray(requests) ? requests : []).filter(r => {
        const searchLower = searchText.toLowerCase();
        const device = deviceMap[r.device_id];
        const matchesSearch = !searchText ||
            (r.user_full_name?.toLowerCase().includes(searchLower)) ||
            (r.user_identity_id?.toLowerCase().includes(searchLower)) ||
            (device?.name.toLowerCase().includes(searchLower)) ||
            (device?.code && device.code.toLowerCase().includes(searchLower));

        const matchesStatus = !statusFilter || r.status === statusFilter;

        let matchesDate = true;
        if (dateRange && dateRange[0] && dateRange[1]) {
            const borrowDate = new Date(r.borrow_date).getTime();
            // @ts-ignore
            const start = dateRange[0].startOf('day').valueOf();
            // @ts-ignore
            const end = dateRange[1].endOf('day').valueOf();
            matchesDate = borrowDate >= start && borrowDate <= end;
        }

        return matchesSearch && matchesStatus && matchesDate;
    }) || [];

    const groupedRequests = React.useMemo(() => {
        if (!filteredRequests) return [];
        const groups: Record<string, RequestData & { devices: RequestData[], ids: string[] }> = {};
        const singles: any[] = [];

        filteredRequests.forEach(r => {
            if (r.group_id) {
                if (!groups[r.group_id]) {
                    groups[r.group_id] = {
                        ...r,
                        devices: [r],
                        ids: [r._id]
                    };
                } else {
                    groups[r.group_id].devices.push(r);
                    groups[r.group_id].ids.push(r._id);
                }
            } else {
                singles.push({ ...r, devices: [r], ids: [r._id] });
            }
        });

        return [...Object.values(groups), ...singles].sort((a, b) => {
            // Priority requests first for pending status
            const aPriority = a.is_priority || a.user_major?.toLowerCase().includes('ttđpt') || a.user_major?.toLowerCase().includes('truyền thông') ? 1 : 0;
            const bPriority = b.is_priority || b.user_major?.toLowerCase().includes('ttđpt') || b.user_major?.toLowerCase().includes('truyền thông') ? 1 : 0;
            if (a.status === 'Pending' && b.status === 'Pending' && aPriority !== bPriority) {
                return bPriority - aPriority;
            }
            return new Date(b.borrow_date).getTime() - new Date(a.borrow_date).getTime();
        });
    }, [filteredRequests]);

    const activeRequests = groupedRequests.filter(r => ['Pending', 'Approved', 'CheckedOut', 'Overdue'].includes(r.status));
    const historyRequests = groupedRequests.filter(r => ['CheckedOut', 'Overdue', 'Returned', 'Rejected', 'Cancelled'].includes(r.status));

    const groupedColumns: TableColumnsType<any> = [
        {
            title: 'Thiết Bị',
            key: 'device_info',
            render: (_, record) => (
                <div>
                    {record.devices.map((d: RequestData) => {
                        const device = deviceMap[d.device_id];
                        return (
                            <div key={d._id} style={{ marginBottom: 4 }}>
                                <Typography.Text strong>{device?.name || 'Unknown'}</Typography.Text>
                                <Typography.Text type="success" style={{ marginLeft: 6, fontWeight: 'bold', fontSize: 13 }}>x{d.quantity || 1}</Typography.Text>
                                <span style={{ color: '#888', marginLeft: 8 }}>({device?.code || 'N/A'})</span>
                            </div>
                        );
                    })}

                    {record.devices.length > 1 && <Tag color="blue">{record.devices.length} Thiết bị</Tag>}
                </div>
            )
        },
        {
            title: 'Người Mượn',
            key: 'borrower',
            width: 240,
            render: (_, record: RequestData) => {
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
                                <Typography.Text strong className="text-sm truncate">
                                    {record.user_full_name || 'N/A'}
                                </Typography.Text>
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
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 flex-wrap">
                                {record.user_identity_id && (
                                    <span className="font-mono text-zinc-700 dark:text-zinc-300 font-semibold">{record.user_identity_id}</span>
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
            }
        },
        { title: 'Ngày Mượn', dataIndex: 'borrow_date', key: 'borrow_date', render: (date: string) => dayjs(date).format('DD/MM/YYYY') },
        { title: 'Ngày Trả ĐK', dataIndex: 'expected_return_date', key: 'expected_return_date', responsive: ['md'] as any[], render: (date: string) => date ? dayjs(date).format('DD/MM/YYYY') : '-' },
        {
            title: 'Trạng Thái',
            dataIndex: 'status',
            key: 'status',
            render: (status, record) => {
                if (status === 'Cancelled') {
                    return (
                        <Tooltip title={record.cancellation_reason ? `Lý do: ${record.cancellation_reason}` : 'Đã hủy yêu cầu'}>
                            <Tag color="error">Đã Hủy</Tag>
                        </Tooltip>
                    );
                }
                let color = 'gold';
                let text = status;
                if (status === 'Approved') { color = 'cyan'; text = 'Đã Duyệt'; }
                if (status === 'CheckedOut') { color = 'green'; text = 'Đang Mượn'; }
                if (status === 'Overdue') { color = 'volcano'; text = 'Quá Hạn'; }
                if (status === 'Returned') { color = 'blue'; text = 'Đã Trả'; }
                if (status === 'Rejected') { color = 'red'; text = 'Từ Chối'; }
                if (status === 'Pending') { text = 'Chờ Duyệt'; }
                return <Tag color={color}>{text}</Tag>;
            }
        },
        {
            title: 'Hành Động',
            key: 'action',
            render: (_, record) => (
                <Space wrap>
                    {isAdminOrManagement && (record.status === 'CheckedOut' || record.status === 'Overdue') && (
                        <Tooltip title="Gửi tin nhắn Zalo nhắc nhở người dùng">
                            <Button
                                size="small"
                                type="primary"
                                style={{ backgroundColor: '#faad14', borderColor: '#faad14' }}
                                icon={<BellOutlined />}
                                onClick={() => {
                                    Modal.confirm({
                                        title: 'Nhắc Trả Máy',
                                        content: 'Hệ thống sẽ gửi ngay một tin nhắn Zalo nhắc nhở người mượn thiết bị này. Bạn có chắc chắn?',
                                        onOk: () => {
                                            remindMutation.mutate({ ids: record.ids });
                                        }
                                    });
                                }}
                            >
                                Nhắc Trả
                            </Button>
                        </Tooltip>
                    )}
                    {isAdminOrManagement && (record.status === 'CheckedOut' || record.status === 'Overdue' || record.status === 'Pending' || record.status === 'Approved') && (
                        <Tooltip title="Quản lý hủy yêu cầu mượn này">
                            <Button
                                size="small"
                                danger
                                icon={<CloseOutlined />}
                                onClick={() => {
                                    setSelectedToCancel([record]);
                                    setIsCancelModalOpen(true);
                                }}
                            >
                                Hủy Đơn
                            </Button>
                        </Tooltip>
                    )}
                </Space>
            ),
        },
    ];

    return (
        <div>
            <div style={{ marginBottom: 24 }}>
                <Title level={2} style={{ margin: 0 }}>Quản Lý Mượn Thiết Bị</Title>
                <Typography.Text type="secondary">Theo dõi và xử lý các yêu cầu mượn thiết bị</Typography.Text>
            </div>

            <Card variant="borderless" className="shadow-sm">
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
                    <Space wrap style={{ width: '100%' }}>
                        <Input
                            placeholder="Tìm kiếm..."
                            prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                            allowClear
                            value={searchText}
                            onChange={e => setSearchText(e.target.value)}
                            style={{ width: '100%', minWidth: 200, maxWidth: 250 }}
                        />
                        <Select
                            placeholder="Trạng Thái"
                            allowClear
                            style={{ width: '100%', minWidth: 120, maxWidth: 150 }}
                            onChange={setStatusFilter}
                            value={statusFilter}
                            options={[
                                { value: 'CheckedOut', label: 'Đang Mượn' },
                                { value: 'Returned', label: 'Đã Trả' },
                                { value: 'Overdue', label: 'Quá Hạn' },
                                { value: 'Cancelled', label: 'Đã Hủy' },
                            ]}
                        />
                        <DatePicker.RangePicker
                            onChange={setDateRange}
                            placeholder={['Từ ngày', 'Đến ngày']}
                        />
                        <Button
                            icon={<FilterOutlined />}
                            onClick={() => { setSearchText(''); setStatusFilter(null); setDateRange(null); }}
                            disabled={!searchText && !statusFilter && !dateRange}
                        >
                            Xóa lọc
                        </Button>
                    </Space>
                    <Button type="primary" icon={<PlusOutlined />} onClick={() => {
                        setActionType('create');
                        setIsModalOpen(true);
                    }}>Ghi Nhận Mượn Mới</Button>
                </div>

                {selectedRowKeys.length > 0 && (
                    <div className="mb-4 p-3 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/40 text-blue-800 dark:text-blue-300 flex flex-wrap items-center gap-3">
                        <span className="font-semibold text-xs">Đã chọn {selectedRowKeys.length} yêu cầu</span>

                        {isAdminOrManagement && activeRequests.some(r => selectedRowKeys.includes(r._id) && r.status === 'Pending') && (
                            <Button
                                type="primary"
                                onClick={() => {
                                    Modal.confirm({
                                        title: 'Duyệt Hàng Loạt',
                                        content: `Bạn có chắc chắn muốn duyệt ${selectedRowKeys.length} yêu cầu này?`,
                                        onOk: () => bulkApproveMutation.mutate(selectedRowKeys)
                                    });
                                }}
                            >
                                Duyệt ({selectedRowKeys.length})
                            </Button>
                        )}

                        {activeRequests.some(r => selectedRowKeys.includes(r._id) && r.status === 'Approved') && (
                            <Button
                                type="primary"
                                onClick={() => {
                                    setActionType('bulk_checkout' as any);
                                    setIsModalOpen(true);
                                }}
                            >
                                Nhận Máy ({selectedRowKeys.length})
                            </Button>
                        )}

                        {isAdminOrManagement && (
                            <Button
                                danger
                                icon={<CloseOutlined />}
                                onClick={() => {
                                    const selected = activeRequests.filter(r => selectedRowKeys.includes(r.group_id || r._id) || selectedRowKeys.includes(r._id));
                                    setSelectedToCancel(selected);
                                    setIsCancelModalOpen(true);
                                }}
                            >
                                Hủy Đơn ({selectedRowKeys.length})
                            </Button>
                        )}
                    </div>
                )}

                <Tabs defaultActiveKey="1" items={[
                    {
                        key: '1',
                        label: <span><SyncOutlined /> Đang Thực Hiện</span>,
                        children: screens.md ? (
                            <Table
                                rowSelection={{
                                    selectedRowKeys,
                                    onChange: (keys, _) => {
                                        setSelectedRowKeys(keys);
                                    },
                                    getCheckboxProps: () => ({
                                        disabled: true,
                                    }),
                                }}
                                columns={groupedColumns}
                                dataSource={activeRequests}
                                rowKey="_id"
                                loading={isLoading}
                                pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `Tổng cộng ${total} mục` }}
                                scroll={{ x: 800 }}
                            />
                        ) : (
                            <div>
                                <Row gutter={[16, 16]}>
                                    {activeRequests.slice((currentPage1 - 1) * pageSize, currentPage1 * pageSize).map((item: any) => {
                                        const isSelected = selectedRowKeys.includes(item._id);
                                        let statusColor = 'gold';
                                        let statusText = item.status;
                                        if (item.status === 'Approved') { statusColor = 'cyan'; statusText = 'Đã Duyệt'; }
                                        if (item.status === 'CheckedOut') { statusColor = 'green'; statusText = 'Đang Mượn'; }
                                        if (item.status === 'Returned') { statusColor = 'blue'; statusText = 'Đã Trả'; }
                                        if (item.status === 'Rejected') { statusColor = 'red'; statusText = 'Từ Chối'; }
                                        if (item.status === 'Pending') { statusText = 'Chờ Duyệt'; }

                                        return (
                                            <Col xs={24} key={item._id}>
                                                <Card
                                                    size="small"
                                                    className="w-full shadow-xs transition"
                                                    style={{
                                                        borderRadius: 8,
                                                        border: isSelected ? '1px solid #3b82f6' : undefined
                                                    }}
                                                    styles={{ body: { padding: 12 } }}
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                                        <div>
                                                            {isAdminOrManagement && (
                                                                <div className="flex items-center gap-2">
                                                                    <Avatar
                                                                        src={item.user_avatar_url}
                                                                        size="small"
                                                                        className="bg-zinc-800 text-white shrink-0 font-semibold"
                                                                    >
                                                                        {item.user_full_name?.charAt(0) || 'U'}
                                                                    </Avatar>
                                                                    <div>
                                                                        <div className="flex items-center gap-1 flex-wrap">
                                                                            <Typography.Text strong className="text-zinc-900 dark:text-zinc-100">{item.user_full_name || 'Unknown'}</Typography.Text>
                                                                            {item.is_priority && <Tag color="purple" className="text-[9px] px-1 py-0 m-0">⭐ Ưu tiên</Tag>}
                                                                        </div>
                                                                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                            {item.user_identity_id || 'N/A'} {item.user_student_class ? `• ${item.user_student_class}` : ''}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )}
                                                            {!isAdminOrManagement && (
                                                                <Typography.Text strong className="text-zinc-900 dark:text-zinc-100">Yêu cầu mượn của bạn</Typography.Text>
                                                            )}
                                                        </div>
                                                        <div style={{ textAlign: 'right' }}>
                                                            <Tag color={statusColor}>{statusText}</Tag>
                                                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono">
                                                                {dayjs(item.borrow_date).format('DD/MM/YYYY')}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/80 mb-2 space-y-1">
                                                        {item.devices.map((d: any) => {
                                                            const device = deviceMap[d.device_id];
                                                            return (
                                                                <div key={d._id} className="flex justify-between text-xs items-center">
                                                                    <span className="text-zinc-800 dark:text-zinc-200">• {device?.name || 'Unknown'} <span className="text-emerald-600 dark:text-emerald-400 font-bold">x{d.quantity || 1}</span></span>
                                                                    <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-mono">({device?.code || 'N/A'})</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <Button
                                                            size="small"
                                                            onClick={() => {
                                                                if (!['Pending', 'Approved'].includes(item.status)) return;
                                                                setSelectedRowKeys(prev =>
                                                                    prev.includes(item._id) ? prev.filter(k => k !== item._id) : [...prev, item._id]
                                                                );
                                                            }}
                                                            disabled={!['Pending', 'Approved'].includes(item.status)}
                                                        >
                                                            {isSelected ? 'Bỏ chọn' : 'Chọn'}
                                                        </Button>

                                                        <Space wrap>
                                                            {isAdminOrManagement && item.status === 'Pending' && (
                                                                <>
                                                                    <Tooltip title="Từ Chối">
                                                                        <Button size="small" danger icon={<CloseOutlined />} onClick={() => {
                                                                            Modal.confirm({
                                                                                title: 'Từ Chối',
                                                                                content: 'Bạn có chắc muốn từ chối?',
                                                                                onOk: () => item.ids.forEach((id: string) => rejectMutation.mutate(id))
                                                                            });
                                                                        }} />
                                                                    </Tooltip>
                                                                    <Button size="small" type="primary" ghost icon={<CheckOutlined />} onClick={() => {
                                                                        Modal.confirm({
                                                                            title: 'Duyệt',
                                                                            content: `Duyệt ${item.devices.length} thiết bị?`,
                                                                            onOk: () => bulkApproveMutation.mutate(item.ids)
                                                                        });
                                                                    }}>
                                                                        Duyệt
                                                                    </Button>
                                                                </>
                                                            )}
                                                            {item.status === 'Approved' && (
                                                                <Button size="small" type="primary" icon={<QrcodeOutlined />} onClick={() => {
                                                                    setSelectedRowKeys(item.ids);
                                                                    setActionType('bulk_checkout');
                                                                    setIsModalOpen(true);
                                                                }} disabled={!isAdminOrManagement && item.user_id !== user?._id}>
                                                                    Nhận Máy
                                                                </Button>
                                                            )}
                                                            {item.status === 'Pending' && item.user_id === user?._id && (
                                                                <Button size="small" danger icon={<CloseOutlined />} onClick={() => {
                                                                    Modal.confirm({
                                                                        title: 'Hủy Yêu Cầu',
                                                                        content: 'Bạn chắc muốn hủy yêu cầu này?',
                                                                         onOk: () => bulkCancelMutation.mutate(item.ids)
                                                                    });
                                                                }}>Hủy</Button>
                                                            )}
                                                            {isAdminOrManagement && (item.status === 'CheckedOut' || item.status === 'Overdue' || item.status === 'Pending' || item.status === 'Approved') && (
                                                                <Button
                                                                    size="small"
                                                                    danger
                                                                    icon={<CloseOutlined />}
                                                                    onClick={() => {
                                                                        setSelectedToCancel([item]);
                                                                        setIsCancelModalOpen(true);
                                                                    }}
                                                                >
                                                                    Hủy
                                                                </Button>
                                                            )}
                                                        </Space>
                                                    </div>
                                                </Card>
                                            </Col>
                                        );
                                    })}
                                </Row>
                                {activeRequests.length > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16, marginBottom: 16 }}>
                                        <Pagination
                                            current={currentPage1}
                                            total={activeRequests.length}
                                            pageSize={pageSize}
                                            onChange={(page: number) => setCurrentPage1(page)}
                                            size="small"
                                        />
                                    </div>
                                )}
                            </div>
                        )
                    },
                    {
                        key: '2', label: <span><HistoryOutlined /> Lịch Sử Mượn</span>, children: (
                            <div>
                                {isAdminOrManagement && (
                                    <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                                        <DatePicker 
                                            picker="month" 
                                            value={exportMonth} 
                                            onChange={(val) => setExportMonth(val)}
                                            format="MM/YYYY"
                                            placeholder="Chọn tháng"
                                        />
                                        <Button 
                                            type="primary" 
                                            icon={<FileExcelOutlined />} 
                                            onClick={handleExport}
                                            style={{ backgroundColor: '#217346', borderColor: '#217346' }}
                                        >
                                            Xuất Báo Cáo Excel
                                        </Button>
                                    </div>
                                )}
                                {screens.md ? (
                                    <Table 
                                        columns={groupedColumns.filter(col => col.key !== 'action')} 
                                        dataSource={historyRequests} 
                                        rowKey="_id" 
                                        loading={isLoading} 
                                        pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `Tổng cộng ${total} mục` }} 
                                        scroll={{ x: 800 }} 
                                    />
                                ) : (
                                    <div>
                                <Row gutter={[16, 16]}>
                                    {historyRequests.slice((currentPage2 - 1) * pageSize, currentPage2 * pageSize).map((item: any) => {
                                        let statusColor = 'gold';
                                        let statusText = item.status;
                                        if (item.status === 'Returned') { statusColor = 'blue'; statusText = 'Đã Trả'; }
                                        if (item.status === 'Rejected') { statusColor = 'red'; statusText = 'Từ Chối'; }
                                        if (item.status === 'Overdue') { statusColor = 'red'; statusText = 'Quá Hạn'; }

                                        return (
                                            <Col xs={24} key={item._id}>
                                                <Card
                                                    size="small"
                                                    className="w-full shadow-xs"
                                                    style={{ borderRadius: 8 }}
                                                    styles={{ body: { padding: 12 } }}
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                                        <div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <Avatar
                                                                src={item.user_avatar_url}
                                                                size="small"
                                                                className="bg-zinc-800 text-white shrink-0 font-semibold"
                                                            >
                                                                {item.user_full_name?.charAt(0) || 'U'}
                                                            </Avatar>
                                                            <div>
                                                                <div className="flex items-center gap-1 flex-wrap">
                                                                    <Typography.Text strong className="text-zinc-900 dark:text-zinc-100">{item.user_full_name || 'Unknown'}</Typography.Text>
                                                                    {item.is_priority && <Tag color="purple" className="text-[9px] px-1 py-0 m-0">⭐ Ưu tiên</Tag>}
                                                                </div>
                                                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                                                    {item.user_identity_id || 'N/A'} {item.user_student_class ? `• ${item.user_student_class}` : ''}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        </div>
                                                        <div style={{ textAlign: 'right' }}>
                                                            <Tag color={statusColor}>{statusText}</Tag>
                                                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono">
                                                                {dayjs(item.borrow_date).format('DD/MM/YYYY')}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800/80 space-y-1">
                                                        {item.devices.map((d: any) => {
                                                            const device = deviceMap[d.device_id];
                                                            return (
                                                                <div key={d._id} className="flex justify-between text-xs items-center">
                                                                    <span className="text-zinc-800 dark:text-zinc-200">• {device?.name || 'Unknown'} <span className="text-emerald-600 dark:text-emerald-400 font-bold">x{d.quantity || 1}</span></span>
                                                                    <span className="text-zinc-500 dark:text-zinc-400 text-[11px] font-mono">({device?.code || 'N/A'})</span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </Card>
                                            </Col>
                                        );
                                    })}
                                </Row>
                                {historyRequests.length > 0 && (
                                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16, marginBottom: 16 }}>
                                        <Pagination
                                            current={currentPage2}
                                            total={historyRequests.length}
                                            pageSize={pageSize}
                                            onChange={(page: number) => setCurrentPage2(page)}
                                            size="small"
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )
            },
        ]} type="card" />
    </Card>

            <BorrowWizardModal
                open={isModalOpen && actionType === 'create'}
                onClose={() => setIsModalOpen(false)}
                onSuccess={() => {
                    setIsModalOpen(false);
                    queryClient.invalidateQueries({ queryKey: ['borrows'] });
                }}
            />

            <Modal
                title={
                    actionType === 'create' ? "Đăng Ký Mượn" :
                        actionType === 'checkout' ? "Nhận Thiết Bị (Quét QR)" :
                            actionType === 'bulk_checkout' ? `Nhận ${selectedRowKeys.length} Thiết Bị (Hàng Loạt)` :
                                "Trả Thiết Bị"
                }
                open={isModalOpen && actionType !== 'create'}
                onOk={handleSubmit}
                onCancel={() => setIsModalOpen(false)}
                confirmLoading={loading || bulkCheckoutMutation.isPending}
                okText="Xác Nhận"
                cancelText="Đóng"
            >
                {actionType === 'checkout' || actionType === 'bulk_checkout' ? (
                    <div>
                        <p>{actionType === 'bulk_checkout' ? "Xác nhận nhận các thiết bị đã chọn?" : "Vui lòng quét mã QR trên thiết bị (Hoặc nhập mã):"}</p>
                        {actionType === 'checkout' && (
                            <Input
                                prefix={<QrcodeOutlined />}
                                placeholder="Mã Thiết Bị / Nội dung QR"
                                value={deviceCode}
                                onChange={e => setDeviceCode(e.target.value)}
                            />
                        )}
                    </div>
                ) : (
                    <div>
                        <p>Vui lòng chụp ảnh tình trạng thiết bị (Tối đa 3 ảnh):</p>
                        <Upload
                            listType="picture-card"
                            fileList={fileList}
                            onChange={({ fileList }) => setFileList(fileList)}
                            beforeUpload={() => false}
                            maxCount={3}
                        >
                            {fileList.length < 3 && <div><CameraOutlined /><div style={{ marginTop: 8 }}>Tải Ảnh</div></div>}
                        </Upload>
                    </div>
                )}
            </Modal>

            <ManagerCancelModal
                open={isCancelModalOpen}
                onClose={() => setIsCancelModalOpen(false)}
                onSuccess={() => {
                    setSelectedRowKeys([]);
                    setSelectedToCancel([]);
                    queryClient.invalidateQueries({ queryKey: ['borrows'] });
                    queryClient.invalidateQueries({ queryKey: ['devices'] });
                }}
                requestsToCancel={selectedToCancel}
                deviceMap={deviceMap}
            />
        </div>
    );
};

export default Borrow;
