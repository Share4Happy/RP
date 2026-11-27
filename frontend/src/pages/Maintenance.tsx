import React, { useState, useEffect } from 'react';
import { Tag, Button, Card, Typography, Table, Space, Tooltip, Badge, Modal, Form, Input, Select, Upload, App, Row, Col, Pagination, Grid, Image, Descriptions } from 'antd';
import { PlusOutlined, CheckCircleOutlined, SearchOutlined, FilterOutlined, EyeOutlined } from '@ant-design/icons';
import type { TableColumnsType, UploadFile } from 'antd';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';
import { compressImageFile } from '../lib/imageCompressor';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { Option } = Select;

interface Incident {
    _id: string;
    title: string;
    device_id: string;
    reported_by: string;
    created_at: string;
    status: string;
    priority: string;
    description?: string;
    images?: string[];
    resolution?: string;
    resolution_notes?: string;
    cost?: number;
    // Enhanced fields from backend
    reporter_name?: string;
    reporter_identity_id?: string;
    device_name?: string;
    device_code?: string;
}

interface Device {
    _id: string;
    name: string;
    code: string;
}

const ReportIncidentModal = ({ open, onCancel, onSuccess }: { open: boolean, onCancel: () => void, onSuccess: () => void }) => {
    const { message } = App.useApp();
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(false);
    const [fileList, setFileList] = useState<UploadFile[]>([]);

    // Fetch devices
    const { data: devices } = useQuery({
        queryKey: ['devices'],
        queryFn: async () => {
            const res = await api.get<Device[]>('/devices/');
            return Array.isArray(res.data) ? res.data : [];
        },
        enabled: open
    });

    const handleReport = async (values: any) => {
        setLoading(true);
        try {
            // Compress and upload images concurrently to /upload/
            const uploadedUrls = await Promise.all(
                fileList.map(async (f) => {
                    const rawFile = (f.originFileObj || f) as File;
                    const compressed = await compressImageFile(rawFile);
                    const formData = new FormData();
                    formData.append('file', compressed);
                    const res = await api.post<{ url: string }>('/upload/', formData, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                    });
                    return res.data.url;
                })
            );

            const payload = {
                title: values.title,
                device_id: values.device_id,
                priority: values.priority,
                description: values.description,
                status: 'Open',
                ticket_type: 'Incident',
                images: uploadedUrls
            };
            await api.post('maintenance/', payload);
            message.success('Báo cáo sự cố thành công!');
            form.resetFields();
            setFileList([]);
            onSuccess();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Báo cáo thất bại');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal
            title="Báo Cáo Sự Cố / Hỏng Hóc"
            open={open}
            onCancel={onCancel}
            onOk={() => form.submit()}
            confirmLoading={loading}
            okText="Gửi Báo Cáo"
            cancelText="Hủy"
        >
            <Form form={form} layout="vertical" onFinish={handleReport}>
                <Form.Item name="title" label="Tiêu Đề" rules={[{ required: true }]}>
                    <Input placeholder="VD: Máy chiếu không lên nguồn" />
                </Form.Item>
                <Form.Item name="device_id" label="Thiết Bị Gặp Sự Cố" rules={[{ required: true }]}>
                    <Select placeholder="Chọn thiết bị" showSearch optionFilterProp="children">
                        {(Array.isArray(devices) ? devices : []).map(d => (
                            <Option key={d._id} value={d._id}>{d.name} ({d.code})</Option>
                        ))}
                    </Select>
                </Form.Item>
                <Form.Item name="priority" label="Mức Độ Ưu Tiên" initialValue="Medium">
                    <Select>
                        <Option value="Low">Thấp</Option>
                        <Option value="Medium">Trung Bình</Option>
                        <Option value="High">Cao</Option>
                        <Option value="Critical">Khẩn Cấp</Option>
                    </Select>
                </Form.Item>
                <Form.Item name="description" label="Mô Tả Chi Tiết">
                    <Input.TextArea rows={4} placeholder="Mô tả chi tiết tình trạng..." />
                </Form.Item>
                <Form.Item label="Hình Ảnh Minh Chứng (Tối đa 3 ảnh)">
                    <Upload
                        listType="picture-card"
                        fileList={fileList}
                        onChange={({ fileList }) => setFileList(fileList)}
                        beforeUpload={() => false}
                        maxCount={3}
                        multiple
                    >
                        {fileList.length < 3 && <div><PlusOutlined /><div style={{ marginTop: 8 }}>Tải Ảnh</div></div>}
                    </Upload>
                </Form.Item>
            </Form>
        </Modal>
    );
};

const ResolveIncidentModal = ({ open, onCancel, onSuccess, ticket }: { open: boolean, onCancel: () => void, onSuccess: () => void, ticket: Incident | null }) => {
    const { message } = App.useApp();
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (ticket) {
            form.setFieldsValue({
                status: ticket.status,
                resolution_notes: ticket.resolution_notes,
                cost: ticket.cost
            });
        }
    }, [ticket, form]);

    const handleUpdate = async (values: any) => {
        if (!ticket) return;
        setLoading(true);
        try {
            await api.put(`maintenance/${ticket._id}/`, values);
            message.success('Cập nhật thành công!');
            onSuccess();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Cập nhật thất bại');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal
            title="Cập Nhật / Xử Lý Sự Cố"
            open={open}
            onCancel={onCancel}
            onOk={() => form.submit()}
            confirmLoading={loading}
            okText="Cập Nhật"
            cancelText="Hủy"
        >
            <Form form={form} layout="vertical" onFinish={handleUpdate}>
                {ticket?.description && (
                    <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50">
                        <div className="font-semibold text-xs text-amber-800 dark:text-amber-400 mb-1">Chi tiết sự cố:</div>
                        <div className="text-xs text-amber-900 dark:text-amber-200">{ticket.description}</div>
                    </div>
                )}
                <Form.Item name="status" label="Trạng Thái">
                    <Select>
                        <Option value="Open">Mới (Open)</Option>
                        <Option value="In Progress">Đang Xử Lý (In Progress)</Option>
                        <Option value="Resolved">Đã Xử Lý (Resolved)</Option>
                        <Option value="Closed">Đóng (Closed)</Option>
                    </Select>
                </Form.Item>
                <Form.Item name="resolution_notes" label="Ghi Chú Xử Lý / Nguyên Nhân">
                    <Input.TextArea rows={4} placeholder="Mô tả nguyên nhân và cách khắc phục..." />
                </Form.Item>
                <Form.Item name="cost" label="Chi Phí Sửa Chữa (VNĐ)">
                    <Input type="number" suffix="VNĐ" style={{ width: '100%' }} />
                </Form.Item>
            </Form>
        </Modal>
    );
};

const ViewIncidentModal = ({ open, onCancel, ticket }: { open: boolean, onCancel: () => void, ticket: Incident | null }) => {
    return (
        <Modal
            title="Chi Tiết Yêu Cầu Bảo Trì"
            open={open}
            onCancel={onCancel}
            footer={[
                <Button key="close" onClick={onCancel}>
                    Đóng
                </Button>
            ]}
            width={600}
        >
            {ticket && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div style={{ textAlign: 'center' }}>
                        {ticket.images && ticket.images.length > 0 ? (
                            <Image.PreviewGroup>
                                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: 8 }}>
                                    {ticket.images.map((url, idx) => (
                                        <Image
                                            key={idx}
                                            width={150}
                                            src={url.startsWith('/') ? `/api/v1${url}` : url}
                                            alt="Incident proof"
                                            style={{ borderRadius: 8, objectFit: 'cover' }}
                                        />
                                    ))}
                                </div>
                            </Image.PreviewGroup>
                        ) : (
                            <div style={{ width: 100, height: 100, background: '#f5f5f5', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', color: '#999', fontSize: 12 }}>
                                Không có hình ảnh minh chứng
                            </div>
                        )}
                    </div>
                    <Descriptions column={1} bordered size="small">
                        <Descriptions.Item label="Tiêu Đề">{ticket.title}</Descriptions.Item>
                        <Descriptions.Item label="Thiết Bị">
                            {ticket.device_name ? `${ticket.device_name} (${ticket.device_code})` : ticket.device_id}
                        </Descriptions.Item>
                        <Descriptions.Item label="Người Báo Cáo">
                            {ticket.reporter_name || ticket.reported_by} {ticket.reporter_identity_id && `(${ticket.reporter_identity_id})`}
                        </Descriptions.Item>
                        <Descriptions.Item label="Ngày Tạo">
                            {dayjs(ticket.created_at).format('DD/MM/YYYY HH:mm')}
                        </Descriptions.Item>
                        <Descriptions.Item label="Mức Độ Ưu Tiên">
                            {(() => {
                                let color = 'green';
                                if (ticket.priority === 'High') color = 'red';
                                if (ticket.priority === 'Medium') color = 'orange';
                                return <Tag color={color}>{ticket.priority}</Tag>;
                            })()}
                        </Descriptions.Item>
                        <Descriptions.Item label="Trạng Thái">
                            {(() => {
                                let s = ticket.status === 'Resolved' ? 'success' : ticket.status === 'In Progress' ? 'warning' : 'processing';
                                let text = ticket.status;
                                if (ticket.status === 'Resolved') text = 'Đã Xử Lý';
                                else if (ticket.status === 'In Progress') text = 'Đang Xử Lý';
                                else if (ticket.status === 'Open') text = 'Mới';
                                return <Badge status={s as any} text={text} />;
                            })()}
                        </Descriptions.Item>
                        <Descriptions.Item label="Chi Tiết Lỗi / Sự Cố">
                            <Text type="danger" style={{ fontStyle: 'italic', fontWeight: 500 }}>
                                {ticket.description || "Không có mô tả chi tiết"}
                            </Text>
                        </Descriptions.Item>
                        {ticket.status === 'Resolved' && (
                            <>
                                <Descriptions.Item label="Kết Quả Giải Quyết">
                                    {ticket.resolution || "Đã xử lý xong"}
                                </Descriptions.Item>
                                <Descriptions.Item label="Ghi Chú Sửa Chữa">
                                    {ticket.resolution_notes || "N/A"}
                                </Descriptions.Item>
                                <Descriptions.Item label="Chi Phí Sửa Chữa">
                                    {ticket.cost ? `${ticket.cost.toLocaleString('vi-VN')} VNĐ` : "0 VNĐ"}
                                </Descriptions.Item>
                            </>
                        )}
                    </Descriptions>
                </div>
            )}
        </Modal>
    );
};

const Maintenance: React.FC = () => {
    const queryClient = useQueryClient();
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [selectedTicket, setSelectedTicket] = useState<Incident | null>(null);
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [priorityFilter, setPriorityFilter] = useState<string | null>(null);
    const { user } = useAuthStore();
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 5;
    const screens = Grid.useBreakpoint();

    // RBAC Check
    const isManagerOrAdmin = user?.role === 'Admin' || user?.role === 'Management' || user?.role === 'Manager';

    const { data: tickets, isLoading } = useQuery({
        queryKey: ['tickets'],
        queryFn: async () => {
            const res = await api.get<Incident[]>('maintenance/');
            return Array.isArray(res.data) ? res.data : [];
        }
    });

    const filteredTickets = (Array.isArray(tickets) ? tickets : []).filter(t => {
        const searchLower = searchText.toLowerCase();
        const matchesSearch = !searchText ||
            t.title.toLowerCase().includes(searchLower) ||
            t.device_id.toLowerCase().includes(searchLower) ||
            t.reported_by.toLowerCase().includes(searchLower);

        const matchesStatus = !statusFilter || t.status === statusFilter;
        const matchesPriority = !priorityFilter || t.priority === priorityFilter;

        return matchesSearch && matchesStatus && matchesPriority;
    }) || [];

    const baseColumns: TableColumnsType<Incident> = [
        {
            title: 'Sự Cố',
            dataIndex: 'title',
            key: 'title',
            render: (text, record) => (
                <Space>
                    {record.images && record.images.length > 0 ? (
                        <img src={record.images[0]?.startsWith('/') ? `/api/v1${record.images[0]}` : record.images[0]} alt="thumb" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }} />
                    ) : (
                        <div style={{ width: 40, height: 40, background: '#f0f0f0', borderRadius: 4 }} />
                    )}
                    <Space direction="vertical" size={0}>
                        <Text strong>{text}</Text>
                        <Text type="secondary" style={{ fontSize: 12 }}>
                            {record.device_name ? `${record.device_name} (${record.device_code})` : `ID: ${String(record.device_id)}`}
                        </Text>
                        {record.description && (
                            <Text type="danger" style={{ fontSize: 12, marginTop: 4, display: 'block', fontStyle: 'italic' }}>
                                Chi tiết: {record.description}
                            </Text>
                        )}
                    </Space>
                </Space>
            )
        },
        {
            title: 'Người Báo',
            key: 'reported_by',
            responsive: ['md'] as any[],
            render: (_, record) => (
                <div>
                    <Text strong>{record.reporter_name || record.reported_by}</Text>
                    {record.reporter_identity_id && (
                        <>
                            <br />
                            <Tag color="blue">{record.reporter_identity_id}</Tag>
                        </>
                    )}
                </div>
            )
        },
        { title: 'Ngày Tạo', dataIndex: 'created_at', key: 'created_at', responsive: ['md'] as any[], render: (date) => dayjs(date).format('DD/MM/YYYY') },
        {
            title: 'Ưu Tiên',
            dataIndex: 'priority',
            key: 'priority',
            responsive: ['sm'] as any[],
            render: (priority) => {
                let color = 'green';
                if (priority === 'High') color = 'red';
                if (priority === 'Medium') color = 'orange';
                return <Tag color={color}>{priority}</Tag>;
            }
        },
        {
            title: 'Trạng Thái',
            dataIndex: 'status',
            key: 'status',
            render: (status) => {
                let s = status === 'Resolved' ? 'success' : status === 'In Progress' ? 'warning' : 'processing';
                let text = status;
                if (status === 'Resolved') text = 'Đã Xử Lý';
                else if (status === 'In Progress') text = 'Đang Xử Lý';
                else if (status === 'Open') text = 'Mới';

                return <Badge status={s as any} text={text} />;
            }
        },
        {
            title: 'Hành Động',
            key: 'actions',
            render: (_, record) => (
                <Space>
                    <Tooltip title="Xem Chi Tiết">
                        <Button
                            size="small"
                            type="default"
                            icon={<EyeOutlined />}
                            onClick={() => {
                                setSelectedTicket(record);
                                setIsViewModalOpen(true);
                            }}
                        />
                    </Tooltip>
                    {isManagerOrAdmin && (
                        <Tooltip title="Cập Nhật / Xử Lý">
                            <Button
                                size="small"
                                type="primary"
                                icon={<CheckCircleOutlined />}
                                onClick={() => {
                                    setSelectedTicket(record);
                                    setIsResolveModalOpen(true);
                                }}
                            />
                        </Tooltip>
                    )}
                </Space>
            )
        }
    ];

    // Disable actions check: we show columns directly
    const columns = baseColumns;

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <Title level={2} style={{ margin: 0 }}>Trung Tâm Bảo Trì</Title>
                    <Text type="secondary">Theo dõi và xử lý sự cố thiết bị</Text>
                </div>
                <Button type="primary" danger icon={<PlusOutlined />} onClick={() => setIsModalOpen(true)}>Báo Cáo Sự Cố</Button>
            </div>

            <Card variant="borderless" className="shadow-sm">
                <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Input
                        placeholder="Tìm theo tiêu đề, device ID..."
                        prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                        style={{ flex: '1 1 200px' }}
                        value={searchText}
                        onChange={e => setSearchText(e.target.value)}
                        allowClear
                    />
                    <Select
                        placeholder="Trạng Thái"
                        style={{ flex: '1 1 120px' }}
                        allowClear
                        onChange={setStatusFilter}
                        value={statusFilter}
                        options={[
                            { value: 'Open', label: 'Mới' },
                            { value: 'In Progress', label: 'Đang Xử Lý' },
                            { value: 'Resolved', label: 'Đã Xử Lý' },
                        ]}
                    />
                    <Select
                        placeholder="Độ Ưu Tiên"
                        style={{ flex: '1 1 120px' }}
                        allowClear
                        onChange={setPriorityFilter}
                        value={priorityFilter}
                        options={[
                            { value: 'Low', label: 'Thấp' },
                            { value: 'Medium', label: 'Trung Bình' },
                            { value: 'High', label: 'Cao' },
                            { value: 'Critical', label: 'Khẩn Cấp' },
                        ]}
                    />
                    <Button
                        icon={<FilterOutlined />}
                        onClick={() => { setSearchText(''); setStatusFilter(null); setPriorityFilter(null); }}
                        disabled={!searchText && !statusFilter && !priorityFilter}
                    >
                        Xóa lọc
                    </Button>
                </div>
                {screens.md ? (
                    <Table columns={columns} dataSource={filteredTickets} rowKey="_id" loading={isLoading} pagination={{ pageSize: 5 }} scroll={{ x: 800 }} />
                ) : (
                    <div>
                        <Row gutter={[16, 16]}>
                            {filteredTickets.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((item: Incident) => {
                                let statusType = item.status === 'Resolved' ? 'success' : item.status === 'In Progress' ? 'warning' : 'processing';
                                let statusText = item.status;
                                if (item.status === 'Resolved') statusText = 'Đã Xử Lý';
                                else if (item.status === 'In Progress') statusText = 'Đang Xử Lý';
                                else if (item.status === 'Open') statusText = 'Mới';

                                let priorityColor = 'green';
                                if (item.priority === 'High') priorityColor = 'red';
                                if (item.priority === 'Medium') priorityColor = 'orange';

                                return (
                                    <Col xs={24} key={item._id}>
                                        <Card
                                            size="small"
                                            className="w-full shadow-xs"
                                            style={{ borderRadius: 8 }}
                                            styles={{ body: { padding: 12 } }}
                                        >
                                            <div style={{ display: 'flex', gap: 12 }}>
                                                <div style={{ flexShrink: 0 }}>
                                                    {item.images && item.images.length > 0 ? (
                                                        <img src={item.images[0]?.startsWith('/') ? `/api/v1${item.images[0]}` : item.images[0]} alt="thumb" className="w-14 h-14 object-cover rounded-lg border border-zinc-200 dark:border-zinc-700" />
                                                    ) : (
                                                        <div className="w-14 h-14 bg-zinc-100 dark:bg-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-[10px] text-zinc-500 font-mono">
                                                            No IMG
                                                        </div>
                                                    )}
                                                </div>
                                                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                        <Text strong className="text-zinc-900 dark:text-zinc-100 text-sm">{item.title}</Text>
                                                    </div>
                                                    <Space size={4} wrap>
                                                        <Badge status={statusType as any} text={<span className="text-xs text-zinc-700 dark:text-zinc-300 font-medium">{statusText}</span>} />
                                                        <Tag color={priorityColor} style={{ marginLeft: 8, marginRight: 0, fontSize: 11 }}>{item.priority}</Tag>
                                                    </Space>
                                                    <div className="text-xs text-zinc-600 dark:text-zinc-300 flex flex-col gap-1 mt-1 font-medium">
                                                        <div>
                                                            TB: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{item.device_name ? `${item.device_name} (${item.device_code})` : item.device_id}</span>
                                                        </div>
                                                        <div>
                                                            Người báo: <span className="font-semibold text-zinc-800 dark:text-zinc-200">{item.reporter_name || item.reported_by}</span> {item.reporter_identity_id && `(${item.reporter_identity_id})`}
                                                        </div>
                                                        <div className="text-zinc-500 dark:text-zinc-400 font-mono text-[11px]">
                                                            Ngày: {dayjs(item.created_at).format('DD/MM/YYYY')}
                                                        </div>
                                                        {item.description && (
                                                            <div className="text-rose-600 dark:text-rose-400 text-xs italic mt-0.5">
                                                                Chi tiết: {item.description}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8, gap: 8 }}>
                                                        <Button
                                                            size="small"
                                                            type="default"
                                                            icon={<EyeOutlined />}
                                                            onClick={() => {
                                                                setSelectedTicket(item);
                                                                setIsViewModalOpen(true);
                                                            }}
                                                        >
                                                            Xem Chi Tiết
                                                        </Button>
                                                        {isManagerOrAdmin && (
                                                            <Button
                                                                size="small"
                                                                type="primary"
                                                                icon={<CheckCircleOutlined />}
                                                                onClick={() => {
                                                                    setSelectedTicket(item);
                                                                    setIsResolveModalOpen(true);
                                                                }}
                                                            >
                                                                Xử Lý
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </Card>
                                    </Col>
                                );
                            })}
                        </Row>
                        {filteredTickets.length > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16, marginBottom: 16 }}>
                                <Pagination
                                    current={currentPage}
                                    total={filteredTickets.length}
                                    pageSize={pageSize}
                                    onChange={(page: number) => setCurrentPage(page)}
                                    size="small"
                                />
                            </div>
                        )}
                    </div>
                )}
            </Card>

            <ReportIncidentModal
                open={isModalOpen}
                onCancel={() => setIsModalOpen(false)}
                onSuccess={() => {
                    setIsModalOpen(false);
                    queryClient.invalidateQueries({ queryKey: ['tickets'] });
                }}
            />

            <ResolveIncidentModal
                open={isResolveModalOpen}
                ticket={selectedTicket}
                onCancel={() => setIsResolveModalOpen(false)}
                onSuccess={() => {
                    setIsResolveModalOpen(false);
                    queryClient.invalidateQueries({ queryKey: ['tickets'] });
                }}
            />

            <ViewIncidentModal
                open={isViewModalOpen}
                ticket={selectedTicket}
                onCancel={() => setIsViewModalOpen(false)}
            />
        </div>
    );
};

export default Maintenance;
