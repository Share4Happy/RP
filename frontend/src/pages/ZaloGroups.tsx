import React, { useEffect, useState } from 'react';
import { Table, Button, Tag, Typography, Space, Tooltip, Popconfirm, Modal, Form, Input, Switch, App, Card, Spin, Grid } from 'antd';
import {
    StopOutlined,
    EditOutlined,
    DeleteOutlined,
    PlusOutlined,
    SendOutlined,
    InfoCircleOutlined,
    ReloadOutlined,
    SyncOutlined,
    TeamOutlined
} from '@ant-design/icons';
import api from '../services/api';

const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

interface ZaloGroup {
    id: string;
    zalo_id: string;
    name: string;
    member_count: number;
    notifications_enabled: boolean;
    created_at?: string;
}

const ZaloGroups: React.FC = () => {
    const screens = useBreakpoint();
    const isMobile = !screens.md; // Mobile view for screen sizes smaller than md

    const { message } = App.useApp();
    const [data, setData] = useState<ZaloGroup[]>([]);
    const [loading, setLoading] = useState(false);
    const [syncing, setSyncing] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingRecord, setEditingRecord] = useState<ZaloGroup | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [form] = Form.useForm();

    const fetchGroups = async () => {
        setLoading(true);
        try {
            const res = await api.get('/zalo-groups/');
            setData(res.data);
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Không thể tải danh sách nhóm Zalo');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchGroups();
    }, []);

    const handleEdit = (record: ZaloGroup) => {
        setEditingRecord(record);
        form.setFieldsValue({
            zalo_id: record.zalo_id,
            name: record.name,
            member_count: record.member_count,
            notifications_enabled: record.notifications_enabled,
        });
        setIsModalOpen(true);
    };

    const handleAdd = () => {
        setEditingRecord(null);
        form.resetFields();
        form.setFieldsValue({ notifications_enabled: true, member_count: 0 });
        setIsModalOpen(true);
    };

    const handleDelete = async (id: string, name: string) => {
        try {
            await api.delete(`/zalo-groups/${id}/`);
            message.success(`Đã xóa nhóm "${name}" khỏi danh sách nhận tin`);
            fetchGroups();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Xóa thất bại');
        }
    };

    const handleToggleNotification = async (record: ZaloGroup) => {
        try {
            await api.put(`/zalo-groups/${record.id}/`, {
                notifications_enabled: !record.notifications_enabled,
            });
            message.success(
                record.notifications_enabled
                    ? `Đã tắt gửi tin nhắn cho nhóm "${record.name}"`
                    : `Đã bật gửi tin nhắn cho nhóm "${record.name}"`
            );
            fetchGroups();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Cập nhật thất bại');
        }
    };

    const syncFromSheets = async () => {
        setSyncing(true);
        try {
            const res = await api.post('/zalo-groups/sync-from-sheets/');
            message.success(res.data.message || `Đã đồng bộ ${res.data.synced} nhóm từ Google Sheets`);
            fetchGroups();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Đồng bộ thất bại');
        } finally {
            setSyncing(false);
        }
    };

    const handleModalOk = async () => {
        const values = await form.validateFields();
        setSubmitting(true);
        try {
            if (editingRecord) {
                await api.put(`/zalo-groups/${editingRecord.id}/`, values);
                message.success('Cập nhật cấu hình nhóm thành công!');
            } else {
                await api.post('/zalo-groups/', values);
                message.success('Đã thêm nhóm vào danh sách nhận tin!');
            }
            setIsModalOpen(false);
            form.resetFields();
            fetchGroups();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Thao tác thất bại');
        } finally {
            setSubmitting(false);
        }
    };

    const columns = [
        {
            title: 'Zalo ID',
            dataIndex: 'zalo_id',
            key: 'zalo_id',
            ellipsis: true,
            render: (text: string) => (
                <Text copyable={{ tooltips: ['Sao chép', 'Đã sao chép!'] }} style={{ fontFamily: 'monospace', fontSize: 13 }}>
                    {text}
                </Text>
            ),
        },
        {
            title: 'Tên nhóm',
            dataIndex: 'name',
            key: 'name',
            render: (text: string) => <Text strong>{text}</Text>,
        },
        {
            title: 'Số thành viên',
            dataIndex: 'member_count',
            key: 'member_count',
            render: (count: number) => <Text>{count} thành viên</Text>,
        },
        {
            title: 'Gửi thông báo',
            dataIndex: 'notifications_enabled',
            key: 'notifications_enabled',
            render: (enabled: boolean) =>
                enabled ? (
                    <Tag color="success" icon={<SendOutlined />}>Đang bật</Tag>
                ) : (
                    <Tag color="default" icon={<StopOutlined />}>Đã tắt</Tag>
                ),
        },
        {
            title: 'Chức năng',
            key: 'actions',
            render: (_: any, record: ZaloGroup) => (
                <Space size={4}>
                    <Tooltip title={record.notifications_enabled ? 'Tắt gửi tin cho nhóm này' : 'Bật gửi tin cho nhóm này'}>
                        <Button
                            type="primary"
                            size="small"
                            icon={record.notifications_enabled ? <StopOutlined /> : <SendOutlined />}
                            onClick={() => handleToggleNotification(record)}
                            style={{
                                background: record.notifications_enabled ? '#f5222d' : '#52c41a',
                                borderColor: record.notifications_enabled ? '#f5222d' : '#52c41a',
                            }}
                        />
                    </Tooltip>
                    <Tooltip title="Chỉnh sửa cấu hình">
                        <Button
                            size="small"
                            icon={<EditOutlined />}
                            style={{ background: '#faad14', borderColor: '#faad14', color: '#fff' }}
                            onClick={() => handleEdit(record)}
                        />
                    </Tooltip>
                    <Tooltip title="Xóa khỏi danh sách">
                        <Popconfirm
                            title={`Xóa nhóm "${record.name}" khỏi danh sách nhận tin?`}
                            description="Nhóm sẽ không còn nhận được tin nhắn thông báo tự động."
                            onConfirm={() => handleDelete(record.id, record.name)}
                            okText="Xóa"
                            cancelText="Hủy"
                            okButtonProps={{ danger: true }}
                        >
                            <Button danger size="small" icon={<DeleteOutlined />} />
                        </Popconfirm>
                    </Tooltip>
                </Space>
            ),
        },
    ];

    return (
        <div style={{ padding: isMobile ? '0' : '0' }}>
            <div style={{ 
                display: 'flex', 
                flexDirection: isMobile ? 'column' : 'row',
                justifyContent: 'space-between', 
                alignItems: isMobile ? 'stretch' : 'flex-start', 
                gap: 16,
                marginBottom: 24 
            }}>
                <div>
                    <Title level={isMobile ? 4 : 3} style={{ margin: 0 }}>Quản lý Nhóm Zalo</Title>
                    <Text type="secondary">
                        Cấu hình các nhóm Zalo nhận thông báo tự động
                    </Text>
                </div>
                <Space wrap={isMobile} style={{ width: isMobile ? '100%' : 'auto', justifyContent: isMobile ? 'center' : 'flex-end' }}>
                    <Button 
                        icon={<ReloadOutlined />} 
                        onClick={fetchGroups} 
                        loading={loading}
                        block={isMobile}
                    >
                        {isMobile ? 'Làm mới' : 'Làm mới'}
                    </Button>
                    <Button
                        icon={<SyncOutlined />}
                        onClick={syncFromSheets}
                        loading={syncing}
                        block={isMobile}
                    >
                        {isMobile ? 'Đồng bộ Sheets' : 'Đồng bộ từ Google Sheets'}
                    </Button>
                    <Button 
                        type="primary" 
                        icon={<PlusOutlined />} 
                        onClick={handleAdd}
                        block={isMobile}
                    >
                        Thêm nhóm
                    </Button>
                </Space>
            </div>

            <div className="mb-6 p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/40 flex items-start gap-3">
                <InfoCircleOutlined className="text-blue-600 dark:text-blue-400 text-base mt-0.5" />
                <div className="text-xs sm:text-sm text-blue-900 dark:text-blue-200">
                    Hệ thống sẽ gửi thông báo vào các nhóm có trạng thái{' '}
                    <Tag color="success" className="mx-1 rounded">Đang bật</Tag>
                    khi có phiếu mượn thiết bị mới.
                </div>
            </div>

            <Spin spinning={loading}>
                {isMobile ? (
                    <div style={{ padding: '0 4px' }}>
                        {data.length === 0 ? (
                            <div className="text-center py-8 text-zinc-400 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
                                Chưa có nhóm nào. Bấm "Thêm nhóm" để bắt đầu.
                            </div>
                        ) : (
                            data.map((item) => (
                                <Card 
                                    key={item.id}
                                    size="small" 
                                    className="mb-3 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs"
                                    styles={{ body: { padding: '12px 16px' } }}
                                >
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                                        <div>
                                            <Text strong className="text-zinc-900 dark:text-zinc-100" style={{ fontSize: 16, display: 'block' }}>{item.name}</Text>
                                            <Space size={4} style={{ marginTop: 4 }}>
                                                <TeamOutlined className="text-zinc-400" />
                                                <Text type="secondary" style={{ fontSize: 13 }}>{item.member_count} thành viên</Text>
                                            </Space>
                                        </div>
                                        {item.notifications_enabled ? (
                                            <Tag color="success" style={{ margin: 0, borderRadius: 4 }}>Bật</Tag>
                                        ) : (
                                            <Tag color="default" style={{ margin: 0, borderRadius: 4 }}>Tắt</Tag>
                                        )}
                                    </div>
                                    
                                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200/60 dark:border-zinc-800 mb-3">
                                        <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 2 }}>Zalo ID:</Text>
                                        <Text copyable style={{ fontFamily: 'monospace', fontSize: 13 }}>{item.zalo_id}</Text>
                                    </div>

                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                        <Button
                                            size="middle"
                                            icon={item.notifications_enabled ? <StopOutlined /> : <SendOutlined />}
                                            onClick={() => handleToggleNotification(item)}
                                            className={item.notifications_enabled ? 'text-rose-600 border-rose-300 dark:border-rose-900' : 'text-emerald-600 border-emerald-300 dark:border-emerald-900'}
                                            style={{ flex: 1, borderRadius: 8 }}
                                        >
                                            {item.notifications_enabled ? 'Tắt' : 'Bật'}
                                        </Button>
                                        <Button
                                            icon={<EditOutlined />}
                                            onClick={() => handleEdit(item)}
                                            style={{ borderRadius: 8 }}
                                        />
                                        <Popconfirm
                                            title={`Xóa nhóm "${item.name}"?`}
                                            onConfirm={() => handleDelete(item.id, item.name)}
                                            okText="Xóa"
                                            cancelText="Hủy"
                                            okButtonProps={{ danger: true }}
                                        >
                                            <Button danger icon={<DeleteOutlined />} style={{ borderRadius: 8 }} />
                                        </Popconfirm>
                                    </div>
                                </Card>
                            ))
                        )}
                    </div>
                ) : (
                    <div className="bg-white dark:bg-[#121215] border border-zinc-200/80 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs p-1 sm:p-2">
                        <Table
                            columns={columns}
                            dataSource={data}
                            rowKey="id"
                            pagination={{ pageSize: 10 }}
                            scroll={{ x: 'max-content' }}
                            locale={{ emptyText: 'Chưa có nhóm nào. Bấm "Thêm nhóm" để bắt đầu.' }}
                        />
                    </div>
                )}
            </Spin>

            <Modal
                title={editingRecord ? 'Chỉnh sửa nhóm nhận tin' : 'Thêm nhóm Zalo mới'}
                open={isModalOpen}
                onOk={handleModalOk}
                onCancel={() => { setIsModalOpen(false); form.resetFields(); }}
                okText={editingRecord ? 'Cập nhật' : 'Thêm nhóm'}
                cancelText="Hủy"
                confirmLoading={submitting}
                centered={isMobile}
                width={isMobile ? '95%' : 520}
            >
                <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
                    <Form.Item
                        name="zalo_id"
                        label="Zalo Group ID"
                        rules={[{ required: true, message: 'Vui lòng nhập Zalo Group ID' }]}
                        extra="ID dài của nhóm Zalo (Lấy từ app Zalo)"
                    >
                        <Input
                            placeholder="VD: 7198656093275904454"
                            disabled={!!editingRecord}
                            size="large"
                        />
                    </Form.Item>
                    <Form.Item
                        name="name"
                        label="Tên nhóm"
                        rules={[{ required: true, message: 'Vui lòng nhập tên nhóm' }]}
                    >
                        <Input placeholder="VD: MEDIA - T&A" size="large" />
                    </Form.Item>
                    <Form.Item name="member_count" label="Số thành viên">
                        <Input type="number" min={0} placeholder="VD: 27" size="large" />
                    </Form.Item>
                    <Form.Item
                        name="notifications_enabled"
                        label="Bật gửi tin nhắn thông báo"
                        valuePropName="checked"
                    >
                        <Switch checkedChildren="Bật" unCheckedChildren="Tắt" />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default ZaloGroups;
