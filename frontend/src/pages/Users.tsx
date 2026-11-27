import React, { useState, useMemo } from 'react';
import {
    Table, Tag, Button, Input, Space, Typography,
    Modal, Form, Select, App, Avatar, Tooltip, Row, Col, Pagination, Grid,
    Switch, Image, Upload, AutoComplete
} from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    SearchOutlined, UserAddOutlined, ReloadOutlined, EditOutlined,
    LockOutlined, UnlockOutlined, StarFilled,
    IdcardOutlined, TeamOutlined, VideoCameraOutlined,
    CameraOutlined
} from '@ant-design/icons';
import api from '../services/api';
import { useAuthStore } from '../store/authStore';
import { compressImageFile } from '../lib/imageCompressor';

const { Title, Text } = Typography;
const { Option } = Select;

export interface User {
    id?: string;
    _id?: string;
    email: string;
    full_name: string;
    identity_id?: string;
    phone_number?: string;
    student_class?: string;
    major?: string;
    faculty?: string;
    user_type?: string;
    avatar_url?: string;
    avatarUrl?: string;
    is_priority?: boolean;
    role: string;
    is_active: boolean;
    can_borrow?: boolean;
    created_at?: string;
}

interface UserStatistics {
    total_users: number;
    priority_users: number;
    ttdpt_students: number;
    lecturers: number;
    other_students: number;
    faculty_breakdown: { faculty: string; count: number }[];
    major_breakdown: { major: string; count: number }[];
    class_breakdown: { student_class: string; count: number }[];
}

const SUGGESTED_MAJORS = [
    { value: 'Truyền thông đa phương tiện' },
    { value: 'Công nghệ thông tin' },
    { value: 'Thiết kế đồ họa' },
    { value: 'Kỹ thuật phần mềm' },
    { value: 'Khoa học dữ liệu' },
    { value: 'An toàn thông tin' },
];

const SUGGESTED_FACULTIES = [
    { value: 'Khoa Công nghệ thông tin & Truyền thông' },
    { value: 'Khoa Mỹ thuật ứng dụng' },
    { value: 'Khoa Điện - Điện tử' },
    { value: 'Khoa Kinh tế & Quản lý' },
];

export const Users: React.FC = () => {
    const { message } = App.useApp();
    const { user: currentUser } = useAuthStore();
    const queryClient = useQueryClient();
    const screens = Grid.useBreakpoint();

    // Filters & Search State
    const [searchText, setSearchText] = useState('');
    const [filterCategory, setFilterCategory] = useState<'all' | 'priority' | 'ttdpt' | 'lecturer' | 'student'>('all');
    const [selectedFaculty, setSelectedFaculty] = useState<string | null>(null);
    const [selectedMajor, setSelectedMajor] = useState<string | null>(null);

    // Modal States
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isEditRoleModalOpen, setIsEditRoleModalOpen] = useState(false);
    const [selectedUser, setSelectedUser] = useState<User | null>(null);

    // Forms
    const [createForm] = Form.useForm();
    const [editForm] = Form.useForm();
    const [editRoleForm] = Form.useForm();

    // Upload State
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string>('');

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const pageSize = 10;

    // GET: Danh sách người dùng
    const { data: users, isLoading } = useQuery({
        queryKey: ['users-list'],
        queryFn: async () => {
            const response = await api.get<User[]>('users/');
            return Array.isArray(response.data) ? response.data : [];
        },
    });

    // GET: Thống kê người dùng
    const { data: stats } = useQuery({
        queryKey: ['users-statistics'],
        queryFn: async () => {
            const response = await api.get<UserStatistics>('users/statistics/');
            return response.data;
        },
    });

    // Helper kiểm tra ưu tiên
    const isUserPriority = (u: User) => {
        if (u.is_priority) return true;
        const uType = (u.user_type || '').toLowerCase();
        if (uType.includes('giảng viên') || uType.includes('gv')) return true;
        const major = (u.major || '').toLowerCase();
        if (major.includes('truyền thông đa phương tiện') || major.includes('ttđpt') || major.includes('ttdpt') || major.includes('multimedia')) return true;
        const sClass = (u.student_class || '').toLowerCase();
        if (sClass.includes('dpt') || sClass.includes('ttdpt')) return true;
        return false;
    };

    const isUserTTDPT = (u: User) => {
        const major = (u.major || '').toLowerCase();
        const sClass = (u.student_class || '').toLowerCase();
        return major.includes('truyền thông đa phương tiện') || major.includes('ttđpt') || major.includes('ttdpt') || major.includes('multimedia') || sClass.includes('dpt');
    };

    const isUserLecturer = (u: User) => {
        const uType = (u.user_type || '').toLowerCase();
        return uType.includes('giảng viên') || uType.includes('gv') || u.role === 'Admin' || u.role === 'Management';
    };

    // Filtered users calculation
    const filteredUsers = useMemo(() => {
        if (!users) return [];
        return users.filter(u => {
            // Text search
            if (searchText.trim()) {
                const s = searchText.toLowerCase();
                const matchText = (
                    (u.full_name || '').toLowerCase().includes(s) ||
                    (u.email || '').toLowerCase().includes(s) ||
                    (u.identity_id || '').toLowerCase().includes(s) ||
                    (u.phone_number || '').toLowerCase().includes(s) ||
                    (u.student_class || '').toLowerCase().includes(s) ||
                    (u.major || '').toLowerCase().includes(s) ||
                    (u.faculty || '').toLowerCase().includes(s)
                );
                if (!matchText) return false;
            }

            // Quick category filter
            if (filterCategory === 'priority' && !isUserPriority(u)) return false;
            if (filterCategory === 'ttdpt' && !isUserTTDPT(u)) return false;
            if (filterCategory === 'lecturer' && !isUserLecturer(u)) return false;
            if (filterCategory === 'student' && isUserLecturer(u)) return false;

            // Faculty filter
            if (selectedFaculty && u.faculty !== selectedFaculty) return false;

            // Major filter
            if (selectedMajor && u.major !== selectedMajor) return false;

            return true;
        });
    }, [users, searchText, filterCategory, selectedFaculty, selectedMajor]);

    // Handle Avatar Upload
    const handleAvatarUpload = async (file: File, formInstance: any) => {
        setUploadingAvatar(true);
        try {
            const compressed = await compressImageFile(file, { maxDimension: 800, quality: 0.85 });
            const formData = new FormData();
            formData.append('file', compressed);
            const res = await api.post('/upload/', formData);
            const uploadedUrl = res.data.secure_url || res.data.url;
            formInstance.setFieldsValue({ avatar_url: uploadedUrl });
            setAvatarPreviewUrl(uploadedUrl);
            message.success('Tải ảnh đại diện thành công!');
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Không thể tải ảnh lên');
        } finally {
            setUploadingAvatar(false);
        }
    };

    // POST: Tạo user mới
    const createUserMutation = useMutation({
        mutationFn: async (values: any) => {
            return await api.post('users/', {
                ...values,
                student_class: values.student_class?.trim() || undefined,
                major: values.major?.trim() || undefined,
                faculty: values.faculty?.trim() || undefined,
                avatar_url: values.avatar_url || undefined,
                user_type: values.user_type || 'Sinh viên',
                is_priority: values.is_priority || false,
            });
        },
        onSuccess: () => {
            message.success('Tạo người dùng thành công!');
            setIsCreateModalOpen(false);
            createForm.resetFields();
            setAvatarPreviewUrl('');
            queryClient.invalidateQueries({ queryKey: ['users-list'] });
            queryClient.invalidateQueries({ queryKey: ['users-statistics'] });
        },
        onError: (error: any) => {
            const msg = error.response?.data?.message || error.response?.data?.detail;
            message.error(msg || 'Tạo người dùng thất bại!');
        },
    });

    // PUT: Chỉnh sửa toàn diện người dùng
    const updateUserMutation = useMutation({
        mutationFn: async ({ userId, data }: { userId: string; data: any }) => {
            return await api.put(`users/${userId}/`, data);
        },
        onSuccess: () => {
            message.success('Cập nhật thông tin người dùng thành công!');
            setIsEditModalOpen(false);
            setSelectedUser(null);
            setAvatarPreviewUrl('');
            queryClient.invalidateQueries({ queryKey: ['users-list'] });
            queryClient.invalidateQueries({ queryKey: ['users-statistics'] });
        },
        onError: (error: any) => {
            const msg = error.response?.data?.message || error.response?.data?.detail;
            message.error(msg || 'Cập nhật thất bại!');
        },
    });

    // PUT: Cập nhật role
    const updateRoleMutation = useMutation({
        mutationFn: async ({ userId, newRole }: { userId: string; newRole: string }) => {
            return await api.put(`users/${userId}/role/`, { role: newRole });
        },
        onSuccess: () => {
            message.success('Cập nhật vai trò thành công!');
            setIsEditRoleModalOpen(false);
            setSelectedUser(null);
            queryClient.invalidateQueries({ queryKey: ['users-list'] });
        },
        onError: (error: any) => {
            const msg = error.response?.data?.message || error.response?.data?.detail;
            message.error(msg || 'Cập nhật vai trò thất bại!');
        },
    });

    // PUT: Cập nhật quyền mượn
    const updateStatusMutation = useMutation({
        mutationFn: async ({ userId, canBorrow }: { userId: string; canBorrow: boolean }) => {
            return await api.put(`users/${userId}/status/`, { can_borrow: canBorrow });
        },
        onSuccess: () => {
            message.success('Cập nhật quyền mượn thành công!');
            queryClient.invalidateQueries({ queryKey: ['users-list'] });
        },
        onError: (error: any) => {
            const msg = error.response?.data?.message || error.response?.data?.detail;
            message.error(msg || 'Cập nhật trạng thái thất bại!');
        }
    });

    const openEditModal = (user: User) => {
        setSelectedUser(user);
        const avatar = user.avatar_url || user.avatarUrl || '';
        setAvatarPreviewUrl(avatar);

        editForm.setFieldsValue({
            full_name: user.full_name,
            email: user.email,
            phone_number: user.phone_number,
            identity_id: user.identity_id,
            user_type: user.user_type || 'Sinh viên',
            student_class: user.student_class,
            major: user.major || undefined,
            faculty: user.faculty || undefined,
            avatar_url: avatar,
            is_priority: isUserPriority(user),
            role: user.role,
            can_borrow: user.can_borrow !== false,
        });
        setIsEditModalOpen(true);
    };

    const openEditRoleModal = (user: User) => {
        setSelectedUser(user);
        editRoleForm.setFieldsValue({ role: user.role });
        setIsEditRoleModalOpen(true);
    };

    const handleEditSubmit = (values: any) => {
        if (!selectedUser) return;
        const targetId = selectedUser.id || selectedUser._id || '';

        updateUserMutation.mutate({
            userId: targetId,
            data: {
                full_name: values.full_name?.trim(),
                phone_number: values.phone_number?.trim(),
                identity_id: values.identity_id?.trim() || undefined,
                user_type: values.user_type,
                student_class: values.student_class?.trim() || undefined,
                major: values.major?.trim() || undefined,
                faculty: values.faculty?.trim() || undefined,
                avatar_url: values.avatar_url || undefined,
                is_priority: values.is_priority,
                role: values.role,
                can_borrow: values.can_borrow,
            }
        });
    };

    const columns = [
        {
            title: 'Học Viên / Người Dùng',
            dataIndex: 'full_name',
            key: 'full_name',
            render: (text: string, record: User) => {
                const avatarSrc = record.avatar_url || record.avatarUrl;
                const isPrio = isUserPriority(record);
                const isTTDPT = isUserTTDPT(record);
                const isGV = isUserLecturer(record);

                return (
                    <div className="flex items-center gap-3">
                        {avatarSrc ? (
                            <Image
                                src={avatarSrc}
                                alt={record.full_name}
                                width={44}
                                height={44}
                                className="rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shadow-2xs"
                                fallback="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='44' height='44' viewBox='0 0 24 24' fill='%23999'><path d='M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z'/></svg>"
                            />
                        ) : (
                            <Avatar
                                size={44}
                                style={{
                                    backgroundColor: isPrio ? '#7c3aed' : '#2563eb',
                                    color: '#ffffff',
                                    fontWeight: 700,
                                    borderRadius: 12,
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
                                }}
                            >
                                {record.full_name?.charAt(0) || 'U'}
                            </Avatar>
                        )}
                        <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-sm">
                                    {text}
                                </span>
                                {isTTDPT && (
                                    <Tag color="purple" className="m-0 text-[11px] font-semibold border-purple-300 dark:border-purple-800 flex items-center gap-1">
                                        <StarFilled className="text-amber-400" /> Ưu tiên TTĐPT
                                    </Tag>
                                )}
                                {isGV && !isTTDPT && (
                                    <Tag color="gold" className="m-0 text-[11px] font-semibold border-amber-300 dark:border-amber-800 flex items-center gap-1">
                                        <StarFilled className="text-amber-500" /> Giảng Viên
                                    </Tag>
                                )}
                            </div>
                            <div className="text-xs text-zinc-400 font-mono mt-0.5">
                                {record.email}
                            </div>
                        </div>
                    </div>
                );
            },
        },
        {
            title: 'MSSV / MSNV',
            dataIndex: 'identity_id',
            key: 'identity_id',
            render: (text: string, record: User) => (
                <div>
                    {text ? (
                        <Tag color="blue" className="font-mono font-medium m-0">{text}</Tag>
                    ) : (
                        <Text type="secondary" italic className="text-xs">Chưa cập nhật</Text>
                    )}
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                        {record.user_type || 'Sinh viên'}
                    </div>
                </div>
            ),
        },
        {
            title: 'Lớp Học',
            dataIndex: 'student_class',
            key: 'student_class',
            render: (text: string) => text ? (
                <Tag color="cyan" className="font-semibold font-mono m-0 text-xs">{text}</Tag>
            ) : (
                <Text type="secondary" italic className="text-xs">—</Text>
            ),
        },
        {
            title: 'Ngành & Khoa',
            key: 'major_faculty',
            responsive: ['md'] as any[],
            render: (_: any, record: User) => (
                <div>
                    <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        {record.major || <span className="text-zinc-400 italic">Chưa xếp ngành</span>}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate max-w-[200px]" title={record.faculty}>
                        {record.faculty || 'Chưa phân khoa'}
                    </div>
                </div>
            ),
        },
        {
            title: 'Số Điện Thoại',
            dataIndex: 'phone_number',
            key: 'phone_number',
            responsive: ['lg'] as any[],
            render: (text: string) => text ? (
                <a href={`tel:${text}`} className="font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline">
                    {text}
                </a>
            ) : (
                <Text type="secondary" italic className="text-xs">Chưa có SĐT</Text>
            ),
        },
        {
            title: 'Vai Trò',
            dataIndex: 'role',
            key: 'role',
            render: (role: string) => {
                let color = 'geekblue';
                if (role === 'Admin') color = 'volcano';
                if (role === 'Management') color = 'gold';
                return <Tag color={color} className="font-semibold text-xs m-0">{role.toUpperCase()}</Tag>;
            },
        },
        {
            title: 'Ưu Tiên Mượn',
            key: 'is_priority',
            width: 150,
            render: (_: any, record: User) => {
                const isPrio = isUserPriority(record);
                const isTTDPT = isUserTTDPT(record);
                const isGV = isUserLecturer(record);
                const targetId = record.id || record._id || '';

                return (
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <Tooltip title={isPrio ? "Bấm để tắt ưu tiên" : "Bấm để bật ưu tiên mượn thiết bị"}>
                            <Switch
                                size="small"
                                checked={isPrio}
                                onChange={(checked) => {
                                    updateUserMutation.mutate({
                                        userId: targetId,
                                        data: { is_priority: checked }
                                    });
                                }}
                                style={{ backgroundColor: isPrio ? '#7c3aed' : undefined }}
                            />
                        </Tooltip>
                        {isTTDPT ? (
                            <Tag color="purple" className="m-0 text-[10px] px-1 py-0 font-semibold">
                                ⭐ TTĐPT
                            </Tag>
                        ) : isGV ? (
                            <Tag color="gold" className="m-0 text-[10px] px-1 py-0 font-semibold">
                                🎓 GV
                            </Tag>
                        ) : isPrio ? (
                            <Tag color="blue" className="m-0 text-[10px] px-1 py-0 font-semibold">
                                ⭐ Ưu tiên
                            </Tag>
                        ) : (
                            <span className="text-zinc-400 text-xs">Thường</span>
                        )}
                    </div>
                );
            },
        },
        {
            title: 'Quyền Mượn',
            key: 'can_borrow',
            render: (_: any, record: User) => (
                record.can_borrow === false ? 
                <Tag color="error" className="m-0 text-xs">Bị khóa mượn</Tag> : 
                <Tag color="success" className="m-0 text-xs">Được phép</Tag>
            )
        },
        {
            title: 'Thao Tác',
            key: 'actions',
            width: 140,
            render: (_: any, record: User) => {
                const isManagementEditingAdmin = currentUser?.role === 'Management' && record.role === 'Admin';
                const isSelf = (record.id === currentUser?._id || record._id === currentUser?._id);
                return (
                    <Space size={4}>
                        <Tooltip title="Chỉnh sửa đầy đủ thông tin (Ảnh, Lớp, Ngành, Ưu tiên)">
                            <Button
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => openEditModal(record)}
                                disabled={isManagementEditingAdmin}
                                className="text-blue-600 border-blue-200 dark:border-blue-900 hover:bg-blue-50"
                            />
                        </Tooltip>

                        <Tooltip title={isManagementEditingAdmin ? "Không thể sửa Admin" : "Sửa vai trò (Role)"}>
                            <Button
                                size="small"
                                icon={<IdcardOutlined />}
                                onClick={() => openEditRoleModal(record)}
                                disabled={isManagementEditingAdmin || isSelf}
                                className="text-purple-600 border-purple-200 dark:border-purple-900 hover:bg-purple-50"
                            />
                        </Tooltip>
                        
                        {(currentUser?.role === 'Admin' || currentUser?.role === 'Management') && (
                            <Tooltip title={record.can_borrow === false ? "Mở khóa quyền mượn" : "Khóa quyền mượn"}>
                                <Button
                                    size="small"
                                    danger={record.can_borrow !== false}
                                    icon={record.can_borrow === false ? <UnlockOutlined /> : <LockOutlined />}
                                    onClick={() => {
                                        Modal.confirm({
                                            title: record.can_borrow === false ? 'Mở khóa mượn thiết bị?' : 'Khóa quyền mượn thiết bị?',
                                            content: `Bạn có chắc chắn muốn ${record.can_borrow === false ? 'mở khóa' : 'khóa'} quyền mượn thiết bị của ${record.full_name}?`,
                                            onOk: () => {
                                                const targetId = record.id || record._id || '';
                                                updateStatusMutation.mutate({ userId: targetId, canBorrow: record.can_borrow === false ? true : false });
                                            }
                                        });
                                    }}
                                    style={{ color: record.can_borrow === false ? '#52c41a' : undefined }}
                                />
                            </Tooltip>
                        )}
                    </Space>
                );
            },
        },
    ];

    return (
        <div className="space-y-6">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <Title level={screens.md ? 2 : 3} style={{ margin: 0 }}>Quản Lý Học Viên & Người Dùng</Title>
                    <Text type="secondary" className="text-xs sm:text-sm">
                        Quản lý hồ sơ học viên, khoa ngành, ảnh thẻ và chính sách ưu tiên mượn thiết bị
                    </Text>
                </div>
                <Space wrap className="w-full sm:w-auto">
                    <Button
                        icon={<ReloadOutlined />}
                        onClick={() => {
                            queryClient.invalidateQueries({ queryKey: ['users-list'] });
                            queryClient.invalidateQueries({ queryKey: ['users-statistics'] });
                            message.info('Đang làm mới dữ liệu...');
                        }}
                    >
                        Làm Mới
                    </Button>
                    <Button
                        type="primary"
                        icon={<UserAddOutlined />}
                        onClick={() => {
                            createForm.resetFields();
                            createForm.setFieldsValue({ user_type: 'Sinh viên', is_priority: false });
                            setAvatarPreviewUrl('');
                            setIsCreateModalOpen(true);
                        }}
                    >
                        Thêm Người Dùng
                    </Button>
                </Space>
            </div>

            {/* Statistics KPI Cards */}
            <Row gutter={[16, 16]}>
                <Col xs={24} sm={12} lg={6}>
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#121215] border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Tổng Người Dùng</p>
                            <h3 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                                {stats?.total_users ?? users?.length ?? 0}
                            </h3>
                            <p className="text-[11px] text-zinc-500 mt-0.5">Tài khoản trong hệ thống</p>
                        </div>
                        <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xl">
                            <TeamOutlined />
                        </div>
                    </div>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#121215] border border-purple-200/80 dark:border-purple-900/60 shadow-xs flex items-center justify-between relative overflow-hidden">
                        <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-xl pointer-events-none" />
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider">SV Ngành TTĐPT</p>
                                <Tag color="purple" className="m-0 text-[10px] px-1 py-0">Ưu Tiên</Tag>
                            </div>
                            <h3 className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-1">
                                {stats?.ttdpt_students ?? 0}
                            </h3>
                            <p className="text-[11px] text-zinc-500 mt-0.5">Truyền thông đa phương tiện</p>
                        </div>
                        <div className="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center text-xl">
                            <VideoCameraOutlined />
                        </div>
                    </div>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#121215] border border-amber-200/80 dark:border-amber-900/60 shadow-xs flex items-center justify-between">
                        <div>
                            <div className="flex items-center gap-1.5">
                                <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Giảng Viên / Cán Bộ</p>
                                <Tag color="gold" className="m-0 text-[10px] px-1 py-0">Ưu Tiên</Tag>
                            </div>
                            <h3 className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                                {stats?.lecturers ?? 0}
                            </h3>
                            <p className="text-[11px] text-zinc-500 mt-0.5">Giảng dạy & Quản lý Lab</p>
                        </div>
                        <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xl">
                            <StarFilled />
                        </div>
                    </div>
                </Col>

                <Col xs={24} sm={12} lg={6}>
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#121215] border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Ngành Khác</p>
                            <h3 className="text-2xl font-bold text-zinc-700 dark:text-zinc-300 mt-1">
                                {stats?.other_students ?? 0}
                            </h3>
                            <p className="text-[11px] text-zinc-500 mt-0.5">CNTT, Đồ họa, Hệ thống...</p>
                        </div>
                        <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center text-xl">
                            <IdcardOutlined />
                        </div>
                    </div>
                </Col>
            </Row>

            {/* Main Content Card */}
            <div className="bg-white dark:bg-[#121215] border border-zinc-200/80 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-xs">
                {/* Search & Filter Header */}
                <div className="p-4 sm:p-5 border-b border-zinc-100 dark:border-zinc-800 space-y-4">
                    {/* Category Tabs */}
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-zinc-400 mr-1">Bộ lọc:</span>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'all'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                    : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            Tất cả ({users?.length || 0})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('priority')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                                filterCategory === 'priority'
                                    ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                    : 'border-purple-200 dark:border-purple-900/60 hover:bg-purple-50 dark:hover:bg-purple-950/40 text-purple-600 dark:text-purple-400'
                            }`}
                        >
                            <StarFilled className="text-amber-400" />
                            <span>⭐ Ưu Tiên Mượn ({stats?.priority_users || 0})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('ttdpt')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                                filterCategory === 'ttdpt'
                                    ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                    : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            <VideoCameraOutlined />
                            <span>SV Ngành TTĐPT ({stats?.ttdpt_students || 0})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('lecturer')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                                filterCategory === 'lecturer'
                                    ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                                    : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            <span>🎓 Giảng Viên ({stats?.lecturers || 0})</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterCategory('student')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                                filterCategory === 'student'
                                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100 shadow-2xs'
                                    : 'border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                            }`}
                        >
                            Sinh Viên ({stats?.other_students ? stats.other_students + (stats?.ttdpt_students || 0) : 0})
                        </button>
                    </div>

                    {/* Inputs & Dropdowns */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <Input
                            placeholder="Tìm kiếm theo Tên, MSSV, SĐT, Lớp, Ngành, Khoa..."
                            prefix={<SearchOutlined className="text-zinc-400" />}
                            className="flex-1"
                            size="middle"
                            value={searchText}
                            onChange={e => setSearchText(e.target.value)}
                            allowClear
                        />

                        <Select
                            placeholder="Lọc theo Ngành"
                            style={{ minWidth: 200 }}
                            allowClear
                            value={selectedMajor}
                            onChange={v => setSelectedMajor(v)}
                        >
                            {Array.from(new Set([
                                ...SUGGESTED_MAJORS.map(m => m.value),
                                ...(stats?.major_breakdown?.map(b => b.major) || [])
                            ])).filter(Boolean).map(major => (
                                <Option key={major} value={major}>{major}</Option>
                            ))}
                        </Select>

                        <Select
                            placeholder="Lọc theo Khoa"
                            style={{ minWidth: 220 }}
                            allowClear
                            value={selectedFaculty}
                            onChange={v => setSelectedFaculty(v)}
                        >
                            {Array.from(new Set([
                                ...SUGGESTED_FACULTIES.map(f => f.value),
                                ...(stats?.faculty_breakdown?.map(b => b.faculty) || [])
                            ])).filter(Boolean).map(faculty => (
                                <Option key={faculty} value={faculty}>{faculty}</Option>
                            ))}
                        </Select>
                    </div>
                </div>

                {/* Table View (Desktop) / Cards (Mobile) */}
                {screens.md ? (
                    <Table
                        columns={columns}
                        dataSource={filteredUsers}
                        rowKey={record => record.id || record._id || Math.random().toString()}
                        loading={isLoading}
                        pagination={{ pageSize: 10, showSizeChanger: true }}
                        scroll={{ x: 1000 }}
                    />
                ) : (
                    <div className="p-3 space-y-3">
                        {filteredUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(item => {
                            const isPrio = isUserPriority(item);
                            const isTTDPT = isUserTTDPT(item);
                            const isGV = isUserLecturer(item);
                            const avatarSrc = item.avatar_url || item.avatarUrl;

                            return (
                                <div
                                    key={item.id || item._id}
                                    className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/60 shadow-2xs space-y-3"
                                >
                                    <div className="flex items-center gap-3">
                                        {avatarSrc ? (
                                            <Image
                                                src={avatarSrc}
                                                width={48}
                                                height={48}
                                                className="rounded-xl object-cover border border-zinc-200"
                                            />
                                        ) : (
                                            <Avatar size={48} style={{ backgroundColor: isPrio ? '#7c3aed' : '#2563eb' }}>
                                                {item.full_name?.charAt(0) || 'U'}
                                            </Avatar>
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center justify-between gap-2">
                                                <h4 className="font-semibold text-zinc-900 dark:text-zinc-100 truncate text-sm">
                                                    {item.full_name}
                                                </h4>
                                                <Tag color={item.role === 'Admin' ? 'volcano' : item.role === 'Management' ? 'gold' : 'blue'}>
                                                    {item.role}
                                                </Tag>
                                            </div>
                                            <p className="text-xs text-zinc-400 font-mono truncate">{item.email}</p>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 text-xs">
                                        <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                                            <span className="text-zinc-400 block text-[10px]">MSSV:</span>
                                            <span className="font-semibold font-mono">{item.identity_id || 'Chưa có'}</span>
                                        </div>
                                        <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
                                            <span className="text-zinc-400 block text-[10px]">Lớp:</span>
                                            <span className="font-semibold text-cyan-600 dark:text-cyan-400 font-mono">{item.student_class || 'Chưa có'}</span>
                                        </div>
                                    </div>

                                    <div className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-semibold text-zinc-800 dark:text-zinc-200">{item.major || 'Chưa xếp ngành'}</span>
                                            {isTTDPT && <Tag color="purple" className="m-0 text-[10px]">⭐ Ưu tiên TTĐPT</Tag>}
                                            {isGV && !isTTDPT && <Tag color="gold" className="m-0 text-[10px]">🎓 Giảng Viên</Tag>}
                                        </div>
                                        <div className="text-[11px] text-zinc-400 mt-0.5">{item.faculty || 'Chưa phân khoa'}</div>
                                    </div>

                                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-zinc-200/60 dark:border-zinc-800">
                                        <Button
                                            size="small"
                                            icon={<EditOutlined />}
                                            onClick={() => openEditModal(item)}
                                        >
                                            Sửa thông tin
                                        </Button>
                                        <Button
                                            size="small"
                                            icon={<IdcardOutlined />}
                                            onClick={() => openEditRoleModal(item)}
                                        >
                                            Sửa quyền
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}

                        {filteredUsers.length > pageSize && (
                            <div className="flex justify-center pt-3">
                                <Pagination
                                    current={currentPage}
                                    total={filteredUsers.length}
                                    pageSize={pageSize}
                                    onChange={p => setCurrentPage(p)}
                                    size="small"
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* MODAL 1: CHỈNH SỬA TOÀN DIỆN NGƯỜI DÙNG */}
            <Modal
                title={
                    <div className="flex items-center gap-2">
                        <EditOutlined className="text-blue-600" />
                        <span>Chỉnh Sửa Hồ Sơ & Quyền Ưu Tiên Người Dùng</span>
                    </div>
                }
                open={isEditModalOpen}
                onCancel={() => { setIsEditModalOpen(false); setSelectedUser(null); }}
                footer={null}
                width={650}
                destroyOnHidden
            >
                {selectedUser && (
                    <Form
                        form={editForm}
                        layout="vertical"
                        onFinish={handleEditSubmit}
                        className="mt-4"
                        onValuesChange={(changed, all) => {
                            if ('identity_id' in changed) {
                                const cleanId = (all.identity_id || '').trim().toUpperCase();
                                if (cleanId.startsWith('GV') || cleanId.startsWith('NV')) {
                                    editForm.setFieldsValue({ user_type: 'Giảng viên', is_priority: true });
                                }
                            }
                            // Tự động bật Ưu tiên nếu ngành là TTĐPT hoặc đối tượng là Giảng viên
                            if ('major' in changed || 'user_type' in changed || 'student_class' in changed || 'identity_id' in changed) {
                                const major = (all.major || '').toLowerCase();
                                const uType = (all.user_type || '').toLowerCase();
                                const sClass = (all.student_class || '').toLowerCase();
                                if (
                                    uType.includes('giảng viên') || uType.includes('gv') ||
                                    major.includes('truyền thông đa phương tiện') || major.includes('ttđpt') || major.includes('ttdpt') ||
                                    sClass.includes('dpt')
                                ) {
                                    editForm.setFieldsValue({ is_priority: true });
                                }
                            }
                        }}
                    >
                        {/* Avatar Upload / Preview */}
                        <div className="p-4 mb-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center gap-4">
                            {avatarPreviewUrl ? (
                                <Image
                                    src={avatarPreviewUrl}
                                    width={72}
                                    height={72}
                                    className="rounded-xl object-cover border border-zinc-300 dark:border-zinc-700 shadow-xs"
                                />
                            ) : (
                                <Avatar size={72} className="bg-blue-600 font-bold text-2xl rounded-xl">
                                    {selectedUser.full_name?.charAt(0) || 'U'}
                                </Avatar>
                            )}
                            <div className="flex-1">
                                <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">Ảnh thẻ / Ảnh chân dung sinh viên</p>
                                <p className="text-[11px] text-zinc-400 mb-2">Ảnh tự động nén siêu tốc &lt;100KB khi tải lên</p>
                                <Upload
                                    beforeUpload={(file) => {
                                        handleAvatarUpload(file, editForm);
                                        return false;
                                    }}
                                    showUploadList={false}
                                    accept="image/*"
                                >
                                    <Button size="small" icon={<CameraOutlined />} loading={uploadingAvatar}>
                                        Tải ảnh mới
                                    </Button>
                                </Upload>
                            </div>
                        </div>

                        <Form.Item name="avatar_url" hidden>
                            <Input />
                        </Form.Item>

                        <Row gutter={16}>
                            <Col span={12}>
                                <Form.Item
                                    name="full_name"
                                    label="Họ và Tên"
                                    rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
                                >
                                    <Input placeholder="Nguyễn Văn A" />
                                </Form.Item>
                            </Col>
                            <Col span={12}>
                                <Form.Item name="identity_id" label="Mã Số Sinh Viên (MSSV) / MSNV">
                                    <Input placeholder="VD: 21110001" />
                                </Form.Item>
                            </Col>
                        </Row>

                        <Row gutter={16}>
                            <Col span={12}>
                                <Form.Item name="email" label="Email (Không thể thay đổi)">
                                    <Input disabled className="font-mono bg-zinc-100 dark:bg-zinc-800" />
                                </Form.Item>
                            </Col>
                            <Col span={12}>
                                <Form.Item name="phone_number" label="Số Điện Thoại">
                                    <Input placeholder="0901234567" />
                                </Form.Item>
                            </Col>
                        </Row>

                        <Row gutter={16}>
                            <Col span={8}>
                                <Form.Item name="user_type" label="Đối Tượng">
                                    <Select>
                                        <Option value="Sinh viên">Sinh viên</Option>
                                        <Option value="Giảng viên">Giảng viên (Ưu tiên)</Option>
                                        <Option value="Cán bộ">Cán bộ / Thủ kho</Option>
                                    </Select>
                                </Form.Item>
                            </Col>
                            <Col span={8}>
                                <Form.Item name="student_class" label="Lớp Học">
                                    <Input placeholder="VD: 21DPT01, 22DPT02..." />
                                </Form.Item>
                            </Col>
                            <Col span={8}>
                                <Form.Item name="role" label="Vai Trò Hệ Thống">
                                    <Select>
                                        <Option value="User">User (Mượn trả)</Option>
                                        <Option value="Management">Management (Quản lý)</Option>
                                        <Option value="Admin">Admin (Quản trị viên)</Option>
                                    </Select>
                                </Form.Item>
                            </Col>
                        </Row>

                        <Row gutter={16}>
                            <Col span={12}>
                                <Form.Item name="major" label="Ngành Học">
                                    <AutoComplete
                                        options={SUGGESTED_MAJORS}
                                        placeholder="Nhập tên ngành học (VD: Truyền thông đa phương tiện...)"
                                        filterOption={(inputValue, option) =>
                                            (option?.value || '').toUpperCase().includes(inputValue.toUpperCase())
                                        }
                                    />
                                </Form.Item>
                            </Col>
                            <Col span={12}>
                                <Form.Item name="faculty" label="Khoa Trực Thuộc">
                                    <AutoComplete
                                        options={SUGGESTED_FACULTIES}
                                        placeholder="Nhập tên khoa (VD: Khoa CNTT & TT...)"
                                        filterOption={(inputValue, option) =>
                                            (option?.value || '').toUpperCase().includes(inputValue.toUpperCase())
                                        }
                                    />
                                </Form.Item>
                            </Col>
                        </Row>

                        {/* Priority & Borrow Switches */}
                        <div className="p-3 mb-4 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-900/40 space-y-3">
                            <div className="flex items-center justify-between">
                                <div>
                                    <span className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                                        <StarFilled className="text-amber-500" />
                                        Chính Sách Ưu Tiên Mượn Thiết Bị
                                    </span>
                                    <p className="text-[11px] text-purple-700/80 dark:text-purple-300/80 mt-0.5">
                                        Tự động ưu tiên xét duyệt nhanh cho SV ngành Truyền thông đa phương tiện &amp; Giảng viên
                                    </p>
                                </div>
                                <Form.Item name="is_priority" valuePropName="checked" className="m-0">
                                    <Switch checkedChildren="Bật" unCheckedChildren="Tắt" />
                                </Form.Item>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-purple-200/60 dark:border-purple-900/60">
                                <div>
                                    <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                                        Quyền mượn thiết bị
                                    </span>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">
                                        Gạt tắt nếu người dùng bị kỷ luật hoặc vi phạm quy chế trả máy
                                    </p>
                                </div>
                                <Form.Item name="can_borrow" valuePropName="checked" className="m-0">
                                    <Switch checkedChildren="Cho phép" unCheckedChildren="Khóa" />
                                </Form.Item>
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                            <Button onClick={() => { setIsEditModalOpen(false); setSelectedUser(null); }}>
                                Hủy Bỏ
                            </Button>
                            <Button type="primary" htmlType="submit" loading={updateUserMutation.isPending}>
                                Lưu Thay Đổi
                            </Button>
                        </div>
                    </Form>
                )}
            </Modal>

            {/* MODAL 2: THÊM NGƯỜI DÙNG MỚI */}
            <Modal
                title={
                    <div className="flex items-center gap-2">
                        <UserAddOutlined className="text-blue-600" />
                        <span>Thêm Học Viên / Người Dùng Mới</span>
                    </div>
                }
                open={isCreateModalOpen}
                onCancel={() => setIsCreateModalOpen(false)}
                footer={null}
                width={650}
                destroyOnHidden
            >
                <Form
                    form={createForm}
                    layout="vertical"
                    onFinish={(v) => createUserMutation.mutate(v)}
                    className="mt-4"
                    onValuesChange={(changed, all) => {
                        if ('identity_id' in changed) {
                            const cleanId = (all.identity_id || '').trim().toUpperCase();
                            if (cleanId.startsWith('GV') || cleanId.startsWith('NV')) {
                                createForm.setFieldsValue({ user_type: 'Giảng viên', is_priority: true });
                            }
                        }
                        if ('major' in changed || 'user_type' in changed || 'student_class' in changed || 'identity_id' in changed) {
                            const major = (all.major || '').toLowerCase();
                            const uType = (all.user_type || '').toLowerCase();
                            const sClass = (all.student_class || '').toLowerCase();
                            if (
                                uType.includes('giảng viên') || uType.includes('gv') ||
                                major.includes('truyền thông đa phương tiện') || major.includes('ttđpt') || major.includes('ttdpt') ||
                                sClass.includes('dpt')
                            ) {
                                createForm.setFieldsValue({ is_priority: true });
                            }
                        }
                    }}
                >
                    {/* Avatar Upload */}
                    <div className="p-3 mb-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center gap-4">
                        {avatarPreviewUrl ? (
                            <Image
                                src={avatarPreviewUrl}
                                width={64}
                                height={64}
                                className="rounded-xl object-cover border border-zinc-300 dark:border-zinc-700"
                            />
                        ) : (
                            <Avatar size={64} icon={<UserAddOutlined />} className="bg-zinc-200 dark:bg-zinc-800 text-zinc-500 rounded-xl" />
                        )}
                        <div className="flex-1">
                            <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 mb-1">Ảnh thẻ học viên</p>
                            <Upload
                                beforeUpload={(file) => {
                                    handleAvatarUpload(file, createForm);
                                    return false;
                                }}
                                showUploadList={false}
                                accept="image/*"
                            >
                                <Button size="small" icon={<CameraOutlined />} loading={uploadingAvatar}>
                                    Tải ảnh lên
                                </Button>
                            </Upload>
                        </div>
                    </div>

                    <Form.Item name="avatar_url" hidden>
                        <Input />
                    </Form.Item>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item
                                name="full_name"
                                label="Họ và Tên"
                                rules={[{ required: true, message: 'Vui lòng nhập họ và tên' }]}
                            >
                                <Input placeholder="Nguyễn Văn A" />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="identity_id" label="Mã Số Sinh Viên (MSSV) / MSNV">
                                <Input placeholder="VD: 21110001" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item
                                name="email"
                                label="Email Đăng Nhập"
                                rules={[{ required: true, type: 'email', message: 'Email không hợp lệ' }]}
                            >
                                <Input placeholder="student@example.com" />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item
                                name="password"
                                label="Mật Khẩu Ban Đầu"
                                rules={[{ required: true, min: 6, message: 'Tối thiểu 6 ký tự' }]}
                            >
                                <Input.Password placeholder="••••••••" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={8}>
                            <Form.Item name="user_type" label="Đối Tượng" initialValue="Sinh viên">
                                <Select>
                                    <Option value="Sinh viên">Sinh viên</Option>
                                    <Option value="Giảng viên">Giảng viên (Ưu tiên)</Option>
                                    <Option value="Cán bộ">Cán bộ</Option>
                                </Select>
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="student_class" label="Lớp Học">
                                <Input placeholder="VD: 21DPT01, 22DPT02..." />
                            </Form.Item>
                        </Col>
                        <Col span={8}>
                            <Form.Item name="phone_number" label="Số Điện Thoại">
                                <Input placeholder="0901234567" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={16}>
                        <Col span={12}>
                            <Form.Item name="major" label="Ngành Học">
                                <AutoComplete
                                    options={SUGGESTED_MAJORS}
                                    placeholder="Nhập tên ngành học (VD: Truyền thông đa phương tiện...)"
                                    filterOption={(inputValue, option) =>
                                        (option?.value || '').toUpperCase().includes(inputValue.toUpperCase())
                                    }
                                />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="faculty" label="Khoa Trực Thuộc">
                                <AutoComplete
                                    options={SUGGESTED_FACULTIES}
                                    placeholder="Nhập tên khoa (VD: Khoa CNTT & TT...)"
                                    filterOption={(inputValue, option) =>
                                        (option?.value || '').toUpperCase().includes(inputValue.toUpperCase())
                                    }
                                />
                            </Form.Item>
                        </Col>
                    </Row>

                    <div className="p-3 mb-4 rounded-xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/80 dark:border-purple-900/40 flex items-center justify-between">
                        <div>
                            <span className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                                <StarFilled className="text-amber-500" />
                                Ưu Tiên Mượn Thiết Bị
                            </span>
                            <p className="text-[11px] text-purple-700/80 dark:text-purple-300/80 mt-0.5">
                                Tự động bật nếu chọn ngành TTĐPT hoặc đối tượng Giảng viên
                            </p>
                        </div>
                        <Form.Item name="is_priority" valuePropName="checked" className="m-0">
                            <Switch checkedChildren="Bật" unCheckedChildren="Tắt" />
                        </Form.Item>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        <Button onClick={() => setIsCreateModalOpen(false)}>Hủy</Button>
                        <Button type="primary" htmlType="submit" loading={createUserMutation.isPending}>
                            Tạo Tài Khoản
                        </Button>
                    </div>
                </Form>
            </Modal>

            {/* MODAL 3: CHỈNH SỬA VAI TRÒ (ROLE) */}
            <Modal
                title={
                    <div className="flex items-center gap-2">
                        <IdcardOutlined className="text-purple-600" />
                        <span>Chỉnh Sửa Quyền &amp; Vai Trò (Role)</span>
                    </div>
                }
                open={isEditRoleModalOpen}
                onCancel={() => { setIsEditRoleModalOpen(false); setSelectedUser(null); }}
                footer={null}
                destroyOnHidden
            >
                {selectedUser && (
                    <Form
                        form={editRoleForm}
                        layout="vertical"
                        onFinish={(v) => {
                            const targetId = selectedUser.id || selectedUser._id || '';
                            updateRoleMutation.mutate({ userId: targetId, newRole: v.role });
                        }}
                        className="mt-4"
                    >
                        <div className="p-3 mb-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
                            <Avatar size={44} className="bg-purple-600 font-bold">
                                {selectedUser.full_name?.charAt(0) || 'U'}
                            </Avatar>
                            <div>
                                <p className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">{selectedUser.full_name}</p>
                                <p className="text-xs text-zinc-400 font-mono">{selectedUser.email}</p>
                            </div>
                        </div>

                        <Form.Item name="role" label="Vai Trò Mới" rules={[{ required: true }]}>
                            <Select size="large">
                                <Option value="Admin">
                                    <Tag color="volcano">ADMIN</Tag> Toàn quyền quản trị hệ thống
                                </Option>
                                <Option value="Management">
                                    <Tag color="gold">MANAGEMENT</Tag> Quản lý kho &amp; Duyệt mượn trả
                                </Option>
                                <Option value="User">
                                    <Tag color="geekblue">USER</Tag> Người dùng / Sinh viên mượn thiết bị
                                </Option>
                            </Select>
                        </Form.Item>

                        <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                            <Button onClick={() => setIsEditRoleModalOpen(false)}>Hủy</Button>
                            <Button type="primary" htmlType="submit" loading={updateRoleMutation.isPending} className="bg-purple-600 hover:bg-purple-700">
                                Lưu Vai Trò
                            </Button>
                        </div>
                    </Form>
                )}
            </Modal>
        </div>
    );
};

export default Users;
