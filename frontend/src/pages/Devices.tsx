import React, { useState } from 'react';
import { Table, Tag, Space, Button, Input, InputNumber, Card, Typography, Tooltip, Modal, Form, Select, App, Upload, Image, Descriptions, Row, Col, Pagination, Grid } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined, SearchOutlined, EyeOutlined, EditOutlined, DeleteOutlined, UploadOutlined, CheckOutlined, CloudOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';
import type { UploadFile, UploadProps } from 'antd';
import { BorrowWizardModal } from '../components/borrow/BorrowWizardModal';
import { compressImageFile } from '../lib/imageCompressor';

// Dùng đường dẫn proxy
const STATIC_BASE = '/api/v1';

const getImageUrl = (url?: string, type: 'thumb' | 'medium' | 'full' = 'full'): string => {
    if (!url) return '';
    let cleanUrl = url.trim();

    // If it's absolute Cloudinary, strip any STATIC_BASE overlays and nén
    if (cleanUrl.includes('res.cloudinary.com')) {
        // Strip if somehow prepended (e.g., /api/v1http...)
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



const { Title, Text } = Typography;
const { Option } = Select;

const DEVICE_TEMPLATES = [
    { label: '📽️ Máy Chiếu', name: 'Máy Chiếu Sony Laser ', location: 'Phòng Lab 101', dept: 'Khoa CNTT', prefix: 'MC' },
    { label: '💻 Laptop / PC', name: 'Laptop Dell Latitude ', location: 'Phòng Máy 202', dept: 'Khoa CNTT', prefix: 'LAP' },
    { label: '📷 Máy Ảnh / Quay', name: 'Máy Ảnh Sony Alpha ', location: 'Studio Media', dept: 'CLB Truyền Thông', prefix: 'CAM' },
    { label: '🔌 Cáp & Phụ Kiện', name: 'Cáp Chuyển Đổi HDMI ', location: 'Kho Thiết Bị', dept: 'Phòng Thực Hành', prefix: 'CAB' },
    { label: '🤖 Kit Vi Mạch IoT', name: 'Bộ Kit Arduino Uno R3 ', location: 'Phòng Lab 102', dept: 'Bộ Môn IoT', prefix: 'IOT' },
];

const COMMON_LOCATIONS = ['Phòng Lab 101', 'Phòng Lab 102', 'Kho Thiết Bị', 'Hội Trường', 'Studio Media'];

const generateQuickCode = (prefix = 'DEV') => {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${randomSuffix}`;
};

interface Device {
    _id: string;
    name: string;
    code?: string;
    status: string;
    location: string;
    category_id: string;
    description: string;
    owner_department?: string; // Added field
    image_urls?: string[];
    quantity: number;
    available_quantity?: number; // Added field
}

// Temporary valid ObjectId for testing until Category Management is built
const MOCK_CATEGORY_ID = "65bf731f2f819a5307b22d11";
const DEFAULT_DEPT = "Khoa CNTT";

const Devices: React.FC = () => {
    const { message } = App.useApp();
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<string | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isViewModalOpen, setIsViewModalOpen] = useState(false);
    const [viewedDevice, setViewedDevice] = useState<Device | null>(null);
    const [form] = Form.useForm();
    const queryClient = useQueryClient();
    const { user } = useAuthStore();
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [uploading, setUploading] = useState(false);
    const [imageUrls, setImageUrls] = useState<string[]>([]);
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 10;
    const screens = Grid.useBreakpoint();
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
    const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
    const [batchForm] = Form.useForm();
    const [isCloudinaryModalOpen, setIsCloudinaryModalOpen] = useState(false);
    const [borrowDeviceId, setBorrowDeviceId] = useState<string | null>(null);

    const { data: cloudinaryImages, isLoading: isCloudinaryLoading } = useQuery({
        queryKey: ['cloudinaryImages'],
        queryFn: async () => {
            const response = await api.get<{ images: string[] }>('upload/cloudinary-images');
            return response.data.images;
        },
        enabled: isCloudinaryModalOpen
    });

    const handleSelectCloudinaryImage = (url: string) => {
        if (imageUrls.includes(url)) {
            message.warning('Ảnh này đã được chọn');
            return;
        }
        if (imageUrls.length >= 5) {
            message.warning('Chỉ được chọn tối đa 5 ảnh');
            return;
        }

        setImageUrls(prev => [...prev, url]);
        setFileList(prev => [...prev, {
            uid: `cloudinary-${Date.now()}`,
            name: `cloudinary-${prev.length}.png`,
            status: 'done',
            url: getImageUrl(url)
        }]);
        message.success('Đã chọn ảnh từ Cloudinary');
    };

    const isManagerOrAdmin = user?.role === 'Admin' || user?.role === 'Management';

    // GET Devices
    const { data: devices, isLoading } = useQuery({
        queryKey: ['devices'],
        queryFn: async () => {
            const response = await api.get<Device[]>('devices/');
            return Array.isArray(response.data) ? response.data : [];
        },
    });

    const filteredDevices = (Array.isArray(devices) ? devices : []).filter(d => {
        const searchLower = searchText.toLowerCase();
        const matchesSearch = !searchText ||
            d.name.toLowerCase().includes(searchLower) ||
            (d.code && d.code.toLowerCase().includes(searchLower));

        const matchesStatus = !statusFilter || d.status === statusFilter;

        return matchesSearch && matchesStatus;
    }) || [];

    // POST Device
    const createDeviceMutation = useMutation({
        mutationFn: async (values: any) => {
            // Append hardcoded category_id for now
            return await api.post('devices/', { ...values, category_id: MOCK_CATEGORY_ID, image_urls: imageUrls });
        },
        onSuccess: () => {
            message.success('Device created successfully');
            closeModal();
            queryClient.invalidateQueries({ queryKey: ['devices'] });
        },
        onError: (error: any) => {
            message.error(error.response?.data?.detail || 'Failed to create device');
        },
    });

    // UPDATE Device
    const updateDeviceMutation = useMutation({
        mutationFn: async ({ id, values }: { id: string, values: any }) => {
            return await api.put(`devices/${id}/`, { ...values, image_urls: imageUrls });
        },
        onSuccess: () => {
            message.success('Cập nhật thiết bị thành công');
            closeModal();
            queryClient.invalidateQueries({ queryKey: ['devices'] });
        },
        onError: (error: any) => {
            message.error(error.response?.data?.detail || 'Cập nhật thất bại');
        },
    });

    // DELETE Device
    const deleteDeviceMutation = useMutation({
        mutationFn: async (id: string) => {
            return await api.delete(`devices/${id}/`);
        },
        onSuccess: () => {
            message.success('Xóa thiết bị thành công');
            queryClient.invalidateQueries({ queryKey: ['devices'] });
        },
        onError: (error: any) => {
            message.error(error.response?.data?.detail || 'Xóa thất bại');
        },
    });

    const [editingDevice, setEditingDevice] = useState<Device | null>(null);

    const handleCreateOrUpdate = (values: any) => {
        if (editingDevice) {
            updateDeviceMutation.mutate({ id: editingDevice._id, values });
        } else {
            createDeviceMutation.mutate(values);
        }
    };

    const handleDelete = (id: string) => {
        Modal.confirm({
            title: 'Xác nhận xóa',
            content: 'Bạn có chắc muốn xóa thiết bị này không?',
            okText: 'Xóa',
            okType: 'danger',
            cancelText: 'Hủy',
            onOk: () => deleteDeviceMutation.mutate(id),
        });
    };

    const handleViewDetails = (device: Device) => {
        setViewedDevice(device);
        setIsViewModalOpen(true);
    };

    const openEditModal = (device: Device) => {
        setEditingDevice(device);
        form.setFieldsValue(device);
        setImageUrls(device.image_urls || []);
        if (device.image_urls && device.image_urls.length > 0) {
            setFileList(device.image_urls.map((url, index) => ({
                uid: `${index}`,
                name: `image-${index}.png`,
                status: 'done',
                url: getImageUrl(url),

            })));
        } else {
            setFileList([]);
        }
        setIsModalOpen(true);
    };

    const closeModal = () => {
        setIsModalOpen(false);
        setEditingDevice(null);
        form.resetFields();
        setFileList([]);
        setImageUrls([]);
    };

    const closeBatchModal = () => {
        setIsBatchModalOpen(false);
        batchForm.resetFields();
    };

    const handleBatchUpdate = async (values: any) => {
        try {
            const payload = {
                ids: selectedRowKeys,
                status: values.status,
                owner_department: values.owner_department
            };
            await api.post('devices/bulk-update/', payload);
            message.success('Cập nhật hàng loạt thành công');
            closeBatchModal();
            setSelectedRowKeys([]);
            queryClient.invalidateQueries({ queryKey: ['devices'] });
        } catch (error: any) {
            message.error(error.response?.data?.detail || 'Cập nhật hàng loạt thất bại');
        }
    };

    const uploadProps: UploadProps = {
        onRemove: (file) => {
            const index = fileList.indexOf(file);
            const newFileList = fileList.slice();
            newFileList.splice(index, 1);
            setFileList(newFileList);

            // Should also remove from imageUrls if it was uploaded
            // But simplifying: assume we rebuild list or user re-uploads if messed up?
            // Better: Filter imageUrls based on remaining files. 
            // However, since we store URL in file.url, we can reconstruct.
            const newImageUrls = newFileList.map(f => f.url ? f.url.replace(STATIC_BASE, '') : '').filter(Boolean);
            setImageUrls(newImageUrls);
        },
        beforeUpload: async (file) => {
            const isImage = file.type.startsWith('image/');
            if (!isImage) {
                message.error('Chỉ được tải lên file hình ảnh!');
                return Upload.LIST_IGNORE;
            }

            setUploading(true);

            try {
                // Client-side instant compression (downscale & shrink size by ~95%)
                const compressed = await compressImageFile(file);
                const formData = new FormData();
                formData.append('file', compressed);

                const response = await api.post('/upload/', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                });
                const url = response.data.url;
                const newFileList = [...fileList, { uid: file.uid, name: file.name, status: 'done', url: getImageUrl(url) }];

                // @ts-ignore
                setFileList(newFileList);
                setImageUrls(prev => [...prev, url]);
                message.success('Tải ảnh thành công');
            } catch (error) {
                message.error('Tải ảnh thất bại');
            } finally {
                setUploading(false);
            }

            return false; // Prevent default upload behavior
        },
        fileList,
    };

    const columns: ColumnsType<Device> = [
        {
            title: 'STT',
            key: 'stt',
            width: 60,
            align: 'center',
            render: (_, __, index) => (currentPage - 1) * pageSize + index + 1,
        },
        {
            title: 'Hình Ảnh',
            dataIndex: 'image_urls',
            key: 'image_urls',
            render: (urls) => (urls && urls.length > 0) ? (
                <Image
                    width={50}
                    src={getImageUrl(urls[0], 'thumb')}

                    alt="Device"
                    style={{ borderRadius: 4, objectFit: 'cover' }}
                />
            ) : <div style={{ width: 50, height: 50, background: '#f0f0f0', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#999' }}>No IMG</div>,
        },
        {
            title: 'Tên Thiết Bị',
            dataIndex: 'name',
            key: 'name',
            render: (text) => <span style={{ fontWeight: 500 }}>{text}</span>,
        },
        {
            title: 'Mã Tài Sản',
            dataIndex: 'code',
            key: 'code',
            responsive: ['lg'],
            render: (text) => text ? <Tag color="blue">{text}</Tag> : <Tag>N/A</Tag>,
        },
        {
            title: 'Số Lượng',
            dataIndex: 'quantity',
            key: 'quantity',
            responsive: ['sm'],
            render: (qty, record) => (
                <Tag color="blue">
                    {record.available_quantity !== undefined ? record.available_quantity : qty} / {qty || 1}
                </Tag>
            ),
        },
        {
            title: 'Trạng Thái',
            key: 'status',
            dataIndex: 'status',
            render: (status) => {
                let color = 'success';
                let text = status;
                if (status === 'Reserved') { color = 'purple'; text = 'Đã Đặt'; }
                if (status === 'Borrowed') { color = 'processing'; text = 'Đang Mượn'; }
                if (status === 'Maintenance') { color = 'warning'; text = 'Bảo Trì'; }
                if (status === 'Broken') { color = 'error'; text = 'Hỏng'; }
                if (status === 'Available') { text = 'Sẵn Sàng'; }
                if (status === 'Classroom') { color = 'cyan'; text = 'Lớp Học'; }
                return (
                    <Tag color={color} key={status} style={{ borderRadius: 12, padding: '0 10px' }}>
                        {text.toUpperCase()}
                    </Tag>
                );
            },
        },
        {
            title: 'Vị Trí',
            dataIndex: 'location',
            key: 'location',
            responsive: ['lg'],
        },
        {
            title: 'Đơn Vị Quản Lý',
            dataIndex: 'owner_department',
            key: 'owner_department',
            responsive: ['lg'],
            render: (text) => {
                const isExternal = text && text !== DEFAULT_DEPT;
                return (
                    <Tag color={isExternal ? "volcano" : "purple"} style={{ fontWeight: isExternal ? 'bold' : 'normal' }}>
                        {text || DEFAULT_DEPT} {isExternal ? "(Ngoài danh mục)" : ""}
                    </Tag>
                );
            }
        },
        {
            title: 'Hành Động',
            key: 'action',
            render: (_, record) => {
                const isAvailable = (record.available_quantity ?? record.quantity) > 0 && record.status !== 'Classroom';
                return (
                    <Space size="small">
                        {isAvailable && (
                            <Button
                                type="primary"
                                size="small"
                                className="bg-blue-600 hover:bg-blue-500 font-medium"
                                onClick={() => setBorrowDeviceId(record._id)}
                            >
                                Mượn ngay
                            </Button>
                        )}
                        <Tooltip title="Xem Chi Tiết">
                            <Button type="text" shape="circle" icon={<EyeOutlined />} onClick={() => handleViewDetails(record)} />
                        </Tooltip>
                        {isManagerOrAdmin && (
                            <>
                                <Tooltip title="Sửa">
                                    <Button type="text" shape="circle" icon={<EditOutlined />} onClick={() => openEditModal(record)} />
                                </Tooltip>
                                <Tooltip title="Xóa">
                                    <Button type="text" danger shape="circle" icon={<DeleteOutlined />} onClick={() => handleDelete(record._id)} />
                                </Tooltip>
                            </>
                        )}
                    </Space>
                );
            },
        },
    ];

    return (
        <div>
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: screens.md ? 24 : 16,
                padding: screens.md ? 0 : '0 4px',
                gap: 12
            }}>
                <div>
                    <Title level={screens.md ? 2 : 3} style={{ margin: 0, fontSize: screens.md ? '1.5rem' : '1.25rem', letterSpacing: '-0.3px' }}>Danh Mục Thiết Bị</Title>
                    <Text type="secondary" style={{ fontSize: screens.md ? 14 : 12 }}>Quản lý và tra cứu thiết bị</Text>
                </div>
                {isManagerOrAdmin && (
                    <Space>
                        {selectedRowKeys.length > 0 && (
                            <Space>
                                <Button 
                                    type="primary" 
                                    icon={<CheckOutlined />} 
                                    onClick={() => handleBatchUpdate({ status: 'Classroom' })}
                                    size={screens.md ? 'middle' : 'small'}
                                    style={{ backgroundColor: '#13c2c2', borderColor: '#13c2c2' }}
                                >
                                    {screens.md ? `Sử dụng cho Lớp học (${selectedRowKeys.length})` : `Lớp học (${selectedRowKeys.length})`}
                                </Button>
                                <Button 
                                    type="default"
                                    icon={<EditOutlined />} 
                                    onClick={() => setIsBatchModalOpen(true)}
                                    size={screens.md ? 'middle' : 'small'}
                                >
                                    {screens.md ? 'Cập nhật khác' : 'Sửa'}
                                </Button>
                            </Space>
                        )}
                        <Button 
                            type="primary" 
                            icon={<PlusOutlined />} 
                            onClick={() => setIsModalOpen(true)}
                            size={screens.md ? 'middle' : 'small'}
                            style={{ borderRadius: 6 }}
                        >
                            {screens.md ? "Thêm Mới" : "Thêm"}
                        </Button>
                    </Space>
                )}
            </div>

            <Card variant="borderless" className="shadow-sm" styles={{ body: { padding: screens.md ? 16 : 12 } }}>
                <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexDirection: screens.md ? 'row' : 'column' }}>
                    <Input
                        placeholder="Tìm theo tên, mã..."
                        prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
                        style={{ width: '100%', flex: screens.md ? '1 1 200px' : 'none' }}
                        value={searchText}
                        onChange={e => {
                            setSearchText(e.target.value);
                            setCurrentPage(1);
                        }}
                        allowClear
                    />
                    <Select
                        placeholder="Lọc theo Trạng Thái"
                        style={{ width: '100%', flex: screens.md ? '0 0 160px' : 'none' }}
                        allowClear
                        onChange={(value) => {
                            setStatusFilter(value);
                            setCurrentPage(1);
                        }}
                        value={statusFilter}
                        options={[
                            { value: 'Available', label: 'Sẵn Sàng' },
                            { value: 'Borrowed', label: 'Đang Mượn' },
                            { value: 'Reserved', label: 'Đã Đặt' },
                            { value: 'Maintenance', label: 'Bảo Trì' },
                            { value: 'Broken', label: 'Hỏng' },
                            { value: 'Classroom', label: 'Lớp Học' },
                        ]}
                    />
                </div>
                {/* Desktop View: Table */}
                {screens.md ? (
                    <Table
                        columns={columns}
                        dataSource={filteredDevices}
                        rowKey="_id"
                        loading={isLoading}
                        rowSelection={isManagerOrAdmin ? {
                            selectedRowKeys,
                            onChange: (keys) => setSelectedRowKeys(keys),
                        } : undefined}
                        pagination={{
                            current: currentPage,
                            pageSize: pageSize,
                            onChange: (page) => setCurrentPage(page),
                            showSizeChanger: false
                        }}
                        scroll={{ x: 1000 }}
                    />
                ) : (
                    <div>
                        <Row gutter={[16, 16]}>
                            {filteredDevices.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((item: Device, index: number) => {
                                let statusColor = 'success';
                                let statusText = item.status;
                                if (item.status === 'Reserved') { statusColor = 'purple'; statusText = 'Đã Đặt'; }
                                if (item.status === 'Borrowed') { statusColor = 'processing'; statusText = 'Đang Mượn'; }
                                if (item.status === 'Maintenance') { statusColor = 'warning'; statusText = 'Bảo Trì'; }
                                if (item.status === 'Broken') { statusColor = 'error'; statusText = 'Hỏng'; }
                                if (item.status === 'Available') { statusText = 'Sẵn Sàng'; }

                                return (
                                    <Col xs={24} key={item._id}>
                                        <Card
                                            size="small"
                                            style={{
                                                width: '100%',
                                                borderRadius: 8,
                                                overflow: 'hidden',
                                                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                                                borderLeft: `4px solid ${statusColor === 'success' ? '#52c41a' :
                                                        statusColor === 'purple' ? '#722ed1' :
                                                            statusColor === 'error' ? '#f5222d' :
                                                                statusColor === 'warning' ? '#faad14' : '#1890ff'
                                                    }`
                                            }}
                                            styles={{ body: { padding: '12px 14px' } }}

                                        >
                                            <div style={{ display: 'flex', gap: 12 }}>
                                                <div style={{ width: 80, height: 80, flexShrink: 0, borderRadius: 6, overflow: 'hidden', background: '#f5f5f5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                    {(item.image_urls && item.image_urls.length > 0) ? (
                                                        <Image
                                                            width="100%"
                                                            height="100%"
                                                            src={getImageUrl(item.image_urls[0], 'thumb')}
                                                            style={{ objectFit: 'cover' }}
                                                        />
                                                    ) : (
                                                        <Text type="secondary" style={{ fontSize: 10 }}>No IMG</Text>
                                                    )}
                                                </div>
                                                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                                    <div>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                                                            <Text strong style={{ fontSize: 14, lineHeight: '1.4' }} ellipsis={{ tooltip: item.name }}>{((currentPage - 1) * pageSize + index + 1)}. {item.name}</Text>
                                                            <Tag color={statusColor} style={{ marginRight: 0, border: 'none' }}>{statusText}</Tag>
                                                        </div>
                                                        <Space size={[0, 4]} wrap style={{ marginBottom: 4 }}>
                                                            {item.code && <Tag color="blue" variant="filled">{item.code}</Tag>}
                                                            <Tag variant="filled">SL: {item.available_quantity !== undefined ? item.available_quantity : item.quantity}/{item.quantity}</Tag>
                                                        </Space>
                                                        <Text type="secondary" style={{ fontSize: 12, display: 'block' }} ellipsis>
                                                            Vị trí: {item.location}
                                                        </Text>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                                                        <Space size="small">
                                                            {(item.available_quantity ?? item.quantity) > 0 && item.status !== 'Classroom' && (
                                                                <Button size="small" type="primary" className="bg-blue-600 font-medium" onClick={() => setBorrowDeviceId(item._id)}>
                                                                    Mượn
                                                                </Button>
                                                            )}
                                                            <Button size="small" type="default" icon={<EyeOutlined />} onClick={() => handleViewDetails(item)}>Xem</Button>
                                                            {isManagerOrAdmin && (
                                                                <>
                                                                    <Button size="small" type="text" icon={<EditOutlined />} onClick={() => openEditModal(item)} />
                                                                    <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => handleDelete(item._id)} />
                                                                </>
                                                            )}
                                                        </Space>
                                                    </div>
                                                </div>
                                            </div>
                                        </Card>
                                    </Col>
                                );
                            })}
                        </Row>
                        {filteredDevices.length > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16, marginBottom: 16 }}>
                                <Pagination
                                    current={currentPage}
                                    total={filteredDevices.length}
                                    pageSize={pageSize}
                                    onChange={(page: number) => setCurrentPage(page)}
                                    size="small"
                                />
                            </div>
                        )}
                    </div>
                )}
            </Card>

            <Modal
                title={
                    <div className="flex items-center gap-2 pb-1 border-b border-zinc-100 dark:border-zinc-800">
                        <span className="text-base font-bold text-zinc-900 dark:text-white">
                            {editingDevice ? "Cập Nhật Thông Tin Thiết Bị" : "Thêm Thiết Bị Mới Vào Kho"}
                        </span>
                    </div>
                }
                open={isModalOpen}
                onCancel={closeModal}
                footer={null}
                width={660}
            >
                <Form layout="vertical" form={form} onFinish={handleCreateOrUpdate} style={{ marginTop: 12 }}>
                    {/* Quick Template Presets for new devices */}
                    {!editingDevice && (
                        <div className="mb-4 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/40">
                            <div className="text-xs font-semibold text-blue-900 dark:text-blue-300 mb-2 flex items-center justify-between">
                                <span>⚡ Mẫu điền nhanh (1 click):</span>
                                <span className="text-[11px] text-blue-700/80 dark:text-blue-400 font-normal">Tự động gợi ý tên, vị trí & mã</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {DEVICE_TEMPLATES.map((tmpl) => (
                                    <button
                                        key={tmpl.label}
                                        type="button"
                                        onClick={() => {
                                            form.setFieldsValue({
                                                name: tmpl.name,
                                                location: tmpl.location,
                                                owner_department: tmpl.dept,
                                                code: generateQuickCode(tmpl.prefix),
                                                quantity: 1,
                                                status: 'Available',
                                            });
                                        }}
                                        className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer shadow-2xs"
                                    >
                                        {tmpl.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <Form.Item label="Hình Ảnh Mô Tả">
                        <Space style={{ marginBottom: 12 }}>
                            <Button 
                                icon={<CloudOutlined />} 
                                onClick={() => setIsCloudinaryModalOpen(true)}
                                size="small"
                            >
                                Chọn từ thư viện Cloudinary
                            </Button>
                        </Space>
                        <Upload
                            listType="picture-card"
                            {...uploadProps}
                        >
                            {fileList.length >= 5 ? null : (
                                <div>
                                    <UploadOutlined style={{ fontSize: 18, color: '#1890ff' }} />
                                    <div style={{ marginTop: 6, fontSize: 11 }}>Tải Ảnh</div>
                                </div>
                            )}
                        </Upload>
                    </Form.Item>

                    <Row gutter={[16, 0]}>
                        <Col xs={24} sm={14}>
                            <Form.Item name="name" label="Tên Thiết Bị" rules={[{ required: true, message: 'Vui lòng nhập tên thiết bị' }]}>
                                <Input placeholder="VD: Máy Chiếu Sony Laser X1" size="middle" />
                            </Form.Item>
                        </Col>
                        <Col xs={24} sm={10}>
                            <Form.Item name="owner_department" label="Đơn Vị Quản Lý" initialValue="Khoa CNTT">
                                <Input placeholder="VD: Khoa CNTT, Phòng Lab..." size="middle" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <div>
                        <Form.Item name="location" label="Vị Trí Lưu Kho / Sử Dụng" rules={[{ required: true, message: 'Vui lòng nhập vị trí' }]} style={{ marginBottom: 6 }}>
                            <Input placeholder="VD: Phòng Lab 101" size="middle" />
                        </Form.Item>
                        <div className="flex flex-wrap items-center gap-1.5 mb-4">
                            <span className="text-[11px] text-zinc-400">Gợi ý nhanh:</span>
                            {COMMON_LOCATIONS.map((loc) => (
                                <button
                                    key={loc}
                                    type="button"
                                    onClick={() => form.setFieldsValue({ location: loc })}
                                    className="px-2 py-0.5 rounded text-[11px] bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950 transition cursor-pointer"
                                >
                                    {loc}
                                </button>
                            ))}
                        </div>
                    </div>

                    <Row gutter={[16, 0]}>
                        <Col xs={24} sm={14}>
                            <Form.Item
                                name="code"
                                label={
                                    <div className="flex items-center justify-between w-full">
                                        <span>Mã Tài Sản / Mã Định Danh</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const currentName = form.getFieldValue('name') || '';
                                                let prefix = 'DEV';
                                                if (currentName.toLowerCase().includes('chiếu')) prefix = 'MC';
                                                else if (currentName.toLowerCase().includes('laptop') || currentName.toLowerCase().includes('máy tính')) prefix = 'LAP';
                                                else if (currentName.toLowerCase().includes('ảnh') || currentName.toLowerCase().includes('cam')) prefix = 'CAM';
                                                else if (currentName.toLowerCase().includes('cáp') || currentName.toLowerCase().includes('dây')) prefix = 'CAB';
                                                else if (currentName.toLowerCase().includes('kit') || currentName.toLowerCase().includes('arduino')) prefix = 'IOT';
                                                form.setFieldsValue({ code: generateQuickCode(prefix) });
                                            }}
                                            className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-normal inline-flex items-center gap-0.5 ml-3 cursor-pointer"
                                        >
                                            ⚡ Tạo mã nhanh
                                        </button>
                                    </div>
                                }
                            >
                                <Input placeholder="VD: MC-001 hoặc mã lô" size="middle" />
                            </Form.Item>
                        </Col>
                        <Col xs={24} sm={10}>
                            <Form.Item
                                name="quantity"
                                label="Số Lượng Máy"
                                initialValue={1}
                                rules={[{ required: true, message: 'Nhập số lượng', type: 'number', min: 1 }]}
                            >
                                <InputNumber min={1} style={{ width: '100%' }} size="middle" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={[16, 0]}>
                        <Col xs={24} sm={24}>
                            <Form.Item name="status" label="Trạng Thái Ban Đầu" initialValue="Available">
                                <Select style={{ width: '100%' }} size="middle">
                                    <Option value="Available">Sẵn Sàng (Cho mượn)</Option>
                                    <Option value="Classroom">Dùng Tại Lớp (Không cho mượn ngoài)</Option>
                                    <Option value="Reserved">Đã Đặt Trước</Option>
                                    <Option value="Maintenance">Đang Bảo Trì</Option>
                                    <Option value="Broken">Hỏng Hóc</Option>
                                </Select>
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item name="description" label="Mô Tả Chi Tiết / Cấu Hình">
                        <Input.TextArea rows={3} placeholder="Ghi chú cấu hình, phụ kiện đi kèm (dây sạc, túi chống sốc...)..." />
                    </Form.Item>

                    <Form.Item style={{ textAlign: 'right', marginBottom: 0, marginTop: 12 }}>
                        <Space>
                            <Button onClick={closeModal}>Hủy</Button>
                            <Button type="primary" htmlType="submit" loading={createDeviceMutation.isPending || updateDeviceMutation.isPending || uploading}>
                                {editingDevice ? "Cập Nhật" : "Tạo Mới"}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>


            <Modal
                title="Chi Tiết Thiết Bị"
                open={isViewModalOpen}
                onCancel={() => setIsViewModalOpen(false)}
                footer={[
                    <Button key="close" onClick={() => setIsViewModalOpen(false)}>
                        Đóng
                    </Button>
                ]}
            >
                {viewedDevice && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div style={{ textAlign: 'center' }}>
                            {viewedDevice.image_urls && viewedDevice.image_urls.length > 0 ? (
                                <Image.PreviewGroup>
                                    <div style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: 8 }}>
                                        {viewedDevice.image_urls.map((url, idx) => (
                                            <Image
                                                key={idx}
                                                width={200}
                                                src={getImageUrl(url, 'medium')}
                                                alt={viewedDevice.name}
                                                style={{ borderRadius: 8, objectFit: 'cover' }}
                                            />
                                        ))}
                                    </div>
                                </Image.PreviewGroup>
                            ) : (
                                <div style={{ width: 200, height: 200, background: '#f0f0f0', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto', color: '#999' }}>
                                    No Image
                                </div>
                            )}
                        </div>
                        <Descriptions column={1} bordered>
                            <Descriptions.Item label="Tên Thiết Bị">{viewedDevice.name}</Descriptions.Item>
                            <Descriptions.Item label="Mã Tài Sản">
                                {viewedDevice.code ? <Tag color="blue">{viewedDevice.code}</Tag> : <Text type="secondary">N/A</Text>}
                            </Descriptions.Item>
                            <Descriptions.Item label="Số Lượng">{viewedDevice.quantity || 1}</Descriptions.Item>
                            <Descriptions.Item label="Trạng Thái">
                                {(() => {
                                    let color = 'success';
                                    let text = viewedDevice.status;
                                    if (text === 'Reserved') { color = 'purple'; text = 'Đã Đặt'; }
                                    if (text === 'Borrowed') { color = 'processing'; text = 'Đang Mượn'; }
                                    if (text === 'Maintenance') { color = 'warning'; text = 'Bảo Trì'; }
                                    if (text === 'Broken') { color = 'error'; text = 'Hỏng'; }
                                    if (text === 'Available') { text = 'Sẵn Sàng'; }
                                    return <Tag color={color}>{text.toUpperCase()}</Tag>;
                                })()}
                            </Descriptions.Item>
                            <Descriptions.Item label="Vị Trí">{viewedDevice.location}</Descriptions.Item>
                            <Descriptions.Item label="Đơn Vị Quản Lý">
                                <Tag color={viewedDevice.owner_department && viewedDevice.owner_department !== DEFAULT_DEPT ? "volcano" : "purple"}>
                                    {viewedDevice.owner_department || DEFAULT_DEPT}
                                </Tag>
                            </Descriptions.Item>
                            <Descriptions.Item label="Mô Tả">{viewedDevice.description || 'Không có mô tả'}</Descriptions.Item>
                        </Descriptions>
                    </div>
                )}
            </Modal>

            {/* Batch Update Modal */}
            <Modal
                title="Cập Nhật Hàng Loạt Thiết Bị"
                open={isBatchModalOpen}
                onCancel={closeBatchModal}
                onOk={() => batchForm.submit()}
                okText="Cập Nhật"
                cancelText="Hủy"
            >
                <div style={{ marginBottom: 16 }}>
                    Đang chọn <strong>{selectedRowKeys.length}</strong> thiết bị.
                </div>
                <Form layout="vertical" form={batchForm} onFinish={handleBatchUpdate}>
                    <Form.Item name="status" label="Trạng Thái Mới" initialValue="Classroom">
                        <Select style={{ width: '100%' }}>
                            <Option value="Available">Sẵn Sàng</Option>
                            <Option value="Classroom">Dành cho Lớp học</Option>
                            <Option value="Maintenance">Bảo Trì</Option>
                            <Option value="Broken">Hỏng</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="owner_department" label="Cập nhật Đơn Vị Quản Lý">
                        <Input placeholder="Nhập tên đơn vị quản lý mới (để trống nếu không đổi)" />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Cloudinary Image Gallery Modal */}
            <Modal
                title="Thư viện hình ảnh Cloudinary"
                open={isCloudinaryModalOpen}
                onCancel={() => setIsCloudinaryModalOpen(false)}
                footer={null}
                width={800}
            >
                <div style={{ maxHeight: '60vh', overflowY: 'auto', padding: '10px' }}>
                    {isCloudinaryLoading ? (
                        <div style={{ textAlign: 'center', padding: '40px' }}>Đang tải danh sách ảnh...</div>
                    ) : (
                        <Row gutter={[12, 12]}>
                            {cloudinaryImages && cloudinaryImages.length > 0 ? (
                                cloudinaryImages.map((url, idx) => {
                                    const isSelected = imageUrls.includes(url);
                                    return (
                                        <Col xs={12} sm={8} md={6} key={idx}>
                                            <Card
                                                hoverable
                                                styles={{ body: { padding: 4 } }}
                                                style={{ 
                                                    border: isSelected ? '2px solid #1890ff' : '1px solid #f0f0f0',
                                                    position: 'relative'
                                                }}
                                                onClick={() => handleSelectCloudinaryImage(url)}
                                            >
                                                <Image
                                                    src={getImageUrl(url, 'thumb')}
                                                    alt="Cloudinary Resource"
                                                    preview={false}
                                                    style={{ width: '100%', height: 120, objectFit: 'cover', borderRadius: 4 }}
                                                />
                                                {isSelected && (
                                                    <div style={{ 
                                                        position: 'absolute', 
                                                        top: 8, 
                                                        right: 8, 
                                                        background: '#1890ff', 
                                                        borderRadius: '50%', 
                                                        width: 20, 
                                                        height: 20, 
                                                        display: 'flex', 
                                                        alignItems: 'center', 
                                                        justifyContent: 'center',
                                                        color: '#fff',
                                                        fontSize: 12
                                                    }}>
                                                        <CheckOutlined />
                                                    </div>
                                                )}
                                            </Card>
                                        </Col>
                                    );
                                })
                            ) : (
                                <Col span={24}>
                                    <div style={{ textAlign: 'center', padding: '40px', color: '#999' }}>Không tìm thấy hình ảnh nào trong thư mục dms_devices.</div>
                                </Col>
                            )}
                        </Row>
                    )}
                </div>
                <div style={{ textAlign: 'right', marginTop: 16 }}>
                    <Button type="primary" onClick={() => setIsCloudinaryModalOpen(false)}>Hoàn tất</Button>
                </div>
            </Modal>

            {borrowDeviceId && (
                <BorrowWizardModal
                    open={!!borrowDeviceId}
                    onClose={() => setBorrowDeviceId(null)}
                    onSuccess={() => {
                        setBorrowDeviceId(null);
                        queryClient.invalidateQueries({ queryKey: ['devices'] });
                    }}
                    initialDeviceId={borrowDeviceId}
                />
            )}

        </div>
    );
};

export default Devices;
