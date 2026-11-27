import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
    ShoppingBag,
    Calendar,
    Clock,
    ArrowLeft,
    ArrowRight,
    Search,
    Plus,
    Minus,
    Trash2,
    CheckCircle2,
    ShieldCheck,
    Loader2,
    X,
    Laptop,
    Sparkles,
} from 'lucide-react';
import { DatePicker, App } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs, { Dayjs } from 'dayjs';
import api from '../../services/api';
import { useAuthStore } from '../../store/authStore';

const STATIC_BASE = '/api/v1';

const getImageUrl = (url?: string, type: 'thumb' | 'medium' | 'full' = 'full'): string => {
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

interface Device {
    _id: string;
    name: string;
    code?: string;
    status: string;
    location?: string;
    image_urls?: string[];
    quantity: number;
    available_quantity?: number;
}

interface BorrowWizardModalProps {
    open: boolean;
    onClose: () => void;
    onSuccess: () => void;
    initialDeviceId?: string;
}

const PURPOSE_PRESETS = [
    '📚 Học tập / Thực hành trên lớp',
    '🔬 Làm đồ án tốt nghiệp / Nghiên cứu',
    '🎪 Phục vụ sự kiện / Hoạt động CLB',
    '👨‍🏫 Hỗ trợ giảng dạy / Thuyết trình',
];

export const BorrowWizardModal: React.FC<BorrowWizardModalProps> = ({
    open,
    onClose,
    onSuccess,
    initialDeviceId,
}) => {
    const { message } = App.useApp();
    const { user } = useAuthStore();

    // Wizard step: 1 = Chọn thiết bị, 2 = Thời gian & Thông tin, 3 = Thành công
    const [step, setStep] = useState<1 | 2 | 3>(1);

    // Cart: deviceId -> quantity
    const [cart, setCart] = useState<Record<string, number>>({});
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE'>('ALL');

    // Step 2 Form States
    const [identityId, setIdentityId] = useState(user?.identity_id || '');
    const [startDate, setStartDate] = useState<Dayjs>(dayjs());
    const [endDate, setEndDate] = useState<Dayjs>(dayjs().hour(17).minute(0).second(0));
    const [purpose, setPurpose] = useState('');
    const [activeDurationPreset, setActiveDurationPreset] = useState<string>('today');
    const [submitting, setSubmitting] = useState(false);

    // Profile completion check: Học viên / Giảng viên phải có đủ thông tin trước khi mượn
    const isLecturer = (user?.user_type || '').toLowerCase().includes('giảng viên') || 
                       (user?.user_type || '').toLowerCase().includes('gv') || 
                       (user?.user_type || '').toLowerCase().includes('cán bộ') ||
                       (user?.identity_id || '').toUpperCase().startsWith('GV') ||
                       (user?.identity_id || '').toUpperCase().startsWith('NV');

    const missingFields = useMemo(() => {
        if (!user) return [];
        const missing: string[] = [];
        if (!user.full_name?.trim()) missing.push('Họ và Tên');
        if (!user.phone_number?.trim()) missing.push('Số Điện Thoại');
        if (!user.identity_id?.trim()) missing.push('Mã Định Danh (MSSV/MSGV)');
        if (!user.major?.trim()) missing.push('Ngành Học');
        if (!user.faculty?.trim()) missing.push('Khoa');
        if (!isLecturer && !user.student_class?.trim()) missing.push('Lớp Học');
        return missing;
    }, [user, isLecturer]);

    // Fetch available devices
    const { data: devices = [], isLoading: isLoadingDevices } = useQuery<Device[]>({
        queryKey: ['available_devices'],
        queryFn: async () => {
            const res = await api.get<Device[]>('devices/');
            return Array.isArray(res.data) ? res.data : [];
        },
        enabled: open,
    });

    const prevOpenRef = useRef(false);

    // Initialize with device if requested
    useEffect(() => {
        if (!open) {
            if (prevOpenRef.current) {
                setCart({});
                setSearchQuery('');
                setPurpose('');
                setStep(1);
            }
            prevOpenRef.current = false;
            return;
        }

        prevOpenRef.current = true;
        setStep(1);

        if (initialDeviceId && devices.length > 0) {
            const dev = devices.find(d => d._id === initialDeviceId);
            const available = dev ? (dev.available_quantity !== undefined ? dev.available_quantity : dev.quantity) : 0;
            if (!dev || available <= 0 || dev.status === 'Classroom') {
                message.warning(`Thiết bị "${dev?.name || 'này'}" hiện đã hết máy sẵn sàng trong kho.`);
                setCart({});
            } else {
                setCart({ [initialDeviceId]: 1 });
            }
        } else if (!initialDeviceId) {
            setCart({});
        }

        if (user?.identity_id) {
            setIdentityId(user.identity_id);
        }

        // Default: pickup now, return by 17:00 today (or tomorrow if past 16:00)
        const now = dayjs();
        if (now.hour() >= 16) {
            setStartDate(now.add(1, 'day').hour(8).minute(0).second(0));
            setEndDate(now.add(1, 'day').hour(17).minute(0).second(0));
            setActiveDurationPreset('tomorrow');
        } else {
            setStartDate(now);
            setEndDate(now.hour(17).minute(0).second(0));
            setActiveDurationPreset('today');
        }
    }, [open, initialDeviceId, devices.length]);

    // Filter catalog
    const filteredDevices = useMemo(() => {
        return devices.filter((d) => {
            const q = searchQuery.toLowerCase().trim();
            const matchesQuery = !q || d.name?.toLowerCase().includes(q) || d.code?.toLowerCase().includes(q);
            const available = d.available_quantity !== undefined ? d.available_quantity : d.quantity;
            const matchesStatus = statusFilter === 'ALL' || (available > 0 && d.status !== 'Classroom');
            return matchesQuery && matchesStatus;
        });
    }, [devices, searchQuery, statusFilter]);

    // Cart calculations
    const totalSelectedDevices = Object.keys(cart).length;
    const totalUnits = Object.values(cart).reduce((sum, qty) => sum + qty, 0);

    const handleAddToCart = (deviceId: string, max: number) => {
        if (max <= 0) {
            message.warning('Thiết bị này hiện đã hết máy sẵn sàng');
            return;
        }
        setCart((prev) => {
            const current = prev[deviceId] || 0;
            if (current >= max) {
                message.warning(`Số lượng tối đa có thể mượn là ${max}`);
                return prev;
            }
            return { ...prev, [deviceId]: current + 1 };
        });
    };

    const handleUpdateQty = (deviceId: string, newQty: number, max: number) => {
        if (newQty <= 0) {
            setCart((prev) => {
                const next = { ...prev };
                delete next[deviceId];
                return next;
            });
            return;
        }
        if (newQty > max) {
            message.warning(`Số lượng tối đa có thể mượn là ${max}`);
            setCart((prev) => ({ ...prev, [deviceId]: max }));
            return;
        }
        setCart((prev) => ({ ...prev, [deviceId]: newQty }));
    };

    // Quick Duration Presets (1-Click)
    const applyDurationPreset = (presetKey: string) => {
        setActiveDurationPreset(presetKey);
        const start = startDate || dayjs();
        if (presetKey === 'today') {
            setEndDate(start.hour(17).minute(0).second(0));
        } else if (presetKey === 'overnight') {
            setEndDate(start.add(1, 'day').hour(9).minute(0).second(0));
        } else if (presetKey === '2days') {
            setEndDate(start.add(2, 'day').hour(17).minute(0).second(0));
        } else if (presetKey === '1week') {
            setEndDate(start.add(7, 'day').hour(17).minute(0).second(0));
        }
    };

    // Quick Pickup Time Presets
    const applyPickupPreset = (presetKey: string) => {
        const now = dayjs();
        if (presetKey === 'now') {
            setStartDate(now);
        } else if (presetKey === 'morning') {
            setStartDate(now.hour(8).minute(0).second(0));
        } else if (presetKey === 'afternoon') {
            setStartDate(now.hour(13).minute(30).second(0));
        } else if (presetKey === 'tomorrow_morning') {
            setStartDate(now.add(1, 'day').hour(8).minute(0).second(0));
        }
    };

    // Proceed from Step 1 to Step 2 with live stock validation
    const handleProceedToStep2 = () => {
        const cartItems = Object.entries(cart).map(([id, qty]) => ({
            device_id: id,
            quantity: qty,
        }));

        if (cartItems.length === 0) {
            message.warning('Vui lòng chọn ít nhất 1 thiết bị để mượn');
            return;
        }

        for (const item of cartItems) {
            const dev = devices.find(d => d._id === item.device_id);
            const available = dev ? (dev.available_quantity !== undefined ? dev.available_quantity : dev.quantity) : 0;
            if (dev && (available <= 0 || dev.status === 'Classroom')) {
                message.error(`Thiết bị "${dev.name}" hiện đã hết máy sẵn sàng.`);
                return;
            }
            if (dev && item.quantity > available) {
                message.error(`Thiết bị "${dev.name}" chỉ còn ${available} máy sẵn sàng (bạn đã chọn ${item.quantity}).`);
                return;
            }
        }

        setStep(2);
    };

    // Submit Borrow Request
    const handleSubmit = async () => {
        const cartItems = Object.entries(cart).map(([id, qty]) => ({
            device_id: id,
            quantity: qty,
        }));

        if (cartItems.length === 0) {
            message.warning('Vui lòng chọn ít nhất 1 thiết bị');
            setStep(1);
            return;
        }

        // Live validation before submission
        for (const item of cartItems) {
            const dev = devices.find(d => d._id === item.device_id);
            const available = dev ? (dev.available_quantity !== undefined ? dev.available_quantity : dev.quantity) : 0;
            if (dev && (available <= 0 || dev.status === 'Classroom')) {
                message.error(`Thiết bị "${dev.name}" hiện đã hết máy sẵn sàng.`);
                setStep(1);
                return;
            }
            if (dev && item.quantity > available) {
                message.error(`Thiết bị "${dev.name}" chỉ còn ${available} máy sẵn sàng trong kho.`);
                setStep(1);
                return;
            }
        }

        if (!purpose.trim()) {
            message.warning('Vui lòng chọn hoặc nhập mục đích mượn thiết bị');
            return;
        }

        if (!user?.identity_id && !identityId.trim()) {
            message.warning('Vui lòng nhập MSSV hoặc MSNV của bạn');
            return;
        }

        if (!startDate || !endDate || endDate.isBefore(startDate) || endDate.isSame(startDate)) {
            message.warning('Thời gian trả dự kiến phải sau thời gian nhận');
            return;
        }

        setSubmitting(true);
        try {
            // Save identity_id if not previously set
            if (!user?.identity_id && identityId.trim()) {
                try {
                    const res = await api.put('/users/me/', {
                        email: user?.email,
                        identity_id: identityId.trim(),
                    });
                    if (res.data) {
                        const updated = { ...res.data, _id: res.data.id || res.data._id || user?._id };
                        useAuthStore.getState().setUser(updated);
                    }
                } catch {
                    // Non-fatal if identity update fails, continue with borrow
                }
            }

            const payload = {
                items: cartItems,
                borrow_date: startDate.toISOString(),
                expected_return_date: endDate.toISOString(),
                purpose: purpose.trim(),
            };

            await api.post('/borrow/', payload);
            setStep(3);
            onSuccess();
        } catch (err: any) {
            const detail = err.response?.data?.detail;
            const errMsg = Array.isArray(detail) ? detail[0]?.msg : detail || 'Gửi yêu cầu mượn thất bại';
            message.error(String(errMsg));
        } finally {
            setSubmitting(false);
        }
    };

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
                onClick={onClose}
                aria-hidden="true"
            />

            {/* Modal Dialog / Bottom Sheet */}
            <div className="relative w-full max-w-2xl bg-white dark:bg-[#121215] border-t sm:border border-zinc-200 dark:border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl z-10 flex flex-col max-h-[92vh] sm:max-h-[85vh] overflow-hidden animate-in slide-in-from-bottom duration-200">
                {/* Modal Header */}
                <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-zinc-50/70 dark:bg-zinc-900/70">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
                            {step === 1 ? <ShoppingBag className="w-4 h-4" /> : <Calendar className="w-4 h-4" />}
                        </div>
                        <div>
                            <h2 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-white">
                                {step === 1
                                    ? 'Bước 1: Chọn Thiết Bị Mượn'
                                    : step === 2
                                    ? 'Bước 2: Thời Gian & Xác Nhận'
                                    : 'Gửi Yêu Cầu Thành Công!'}
                            </h2>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {step === 1
                                    ? 'Chọn các thiết bị bạn cần và số lượng'
                                    : step === 2
                                    ? 'Chọn thời gian nhận/trả và mục đích sử dụng'
                                    : 'Yêu cầu của bạn đã được ghi nhận trên hệ thống'}
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* BẮT BUỘC ĐIỀN ĐỦ HỒ SƠ PROFILE TRƯỚC KHI MƯỢN THIẾT BỊ */}
                {missingFields.length > 0 ? (
                    <div className="p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-4 my-auto">
                        <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-900/60 shadow-xs">
                            <ShieldCheck className="w-7 h-7" />
                        </div>
                        <div className="max-w-md space-y-2">
                            <h3 className="text-base sm:text-lg font-bold text-zinc-900 dark:text-white">
                                Vui Lòng Hoàn Tất Hồ Sơ Cá Nhân
                            </h3>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                                Để đảm bảo an toàn thiết bị và quy trình xét duyệt, bạn cần cập nhật đầy đủ thông tin cá nhân trước khi tạo phiếu mượn thiết bị.
                            </p>
                            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-left">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 block mb-1.5">
                                    Thông tin bạn còn thiếu:
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                    {missingFields.map((field) => (
                                        <span
                                            key={field}
                                            className="px-2.5 py-0.5 rounded-md bg-white dark:bg-zinc-800 border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-semibold text-xs"
                                        >
                                            • {field}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-3 pt-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2 rounded-xl text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                            >
                                Để sau
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    onClose();
                                    window.dispatchEvent(new CustomEvent('open-profile-modal'));
                                }}
                                className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 active:scale-95 transition shadow-xs flex items-center gap-2 cursor-pointer"
                            >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Cập Nhật Hồ Sơ Ngay</span>
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* =========================================================================
                            STEP 1: BROWSE CATALOG & CHOOSE DEVICES (SHOPEE STYLE)
                           ========================================================================= */}
                {step === 1 && (
                    <div className="flex-1 flex flex-col min-h-0">
                        {/* Search & Filter Header */}
                        <div className="p-3 sm:p-4 border-b border-zinc-100 dark:border-zinc-800/80 space-y-2.5 shrink-0 bg-white dark:bg-[#121215]">
                            <div className="relative">
                                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Tìm theo tên máy, mã thiết bị (Canon, Mic, Tripod...)"
                                    className="w-full pl-9 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500 transition"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => setSearchQuery('')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {/* Filter Chips */}
                            <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs no-scrollbar">
                                <button
                                    onClick={() => setStatusFilter('ALL')}
                                    className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition text-xs ${
                                        statusFilter === 'ALL'
                                            ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold'
                                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                                    }`}
                                >
                                    Tất cả ({devices.length})
                                </button>
                                <button
                                    onClick={() => setStatusFilter('AVAILABLE')}
                                    className={`px-3 py-1 rounded-lg font-medium whitespace-nowrap transition text-xs flex items-center gap-1.5 ${
                                        statusFilter === 'AVAILABLE'
                                            ? 'bg-emerald-600 text-white font-semibold'
                                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20'
                                    }`}
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    <span>Còn sẵn trong kho</span>
                                </button>
                            </div>
                        </div>

                        {/* Device List (Scrollable) */}
                        <div className="flex-1 overflow-y-auto p-3 sm:p-4 divide-y divide-zinc-100 dark:divide-zinc-800/60 space-y-2">
                            {isLoadingDevices ? (
                                <div className="py-16 text-center space-y-2">
                                    <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
                                    <p className="text-xs text-zinc-500 font-mono">Đang tải kho thiết bị...</p>
                                </div>
                            ) : filteredDevices.length === 0 ? (
                                <div className="py-12 text-center space-y-2">
                                    <Laptop className="w-8 h-8 text-zinc-400 mx-auto" />
                                    <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                                        Không tìm thấy thiết bị phù hợp
                                    </p>
                                    <p className="text-[11px] text-zinc-500">
                                        Thử tìm với từ khóa khác hoặc bấm nút "Tất cả".
                                    </p>
                                </div>
                            ) : (
                                filteredDevices.map((d) => {
                                    const available = d.available_quantity !== undefined ? d.available_quantity : d.quantity;
                                    const isClassroom = d.status === 'Classroom';
                                    const isOutOfStock = available <= 0 && !isClassroom;
                                    const inCartQty = cart[d._id] || 0;

                                    return (
                                        <div
                                            key={d._id}
                                            className={`pt-2.5 pb-2.5 px-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                                                inCartQty > 0
                                                    ? 'border-blue-500 bg-blue-50/30 dark:bg-blue-950/20 shadow-2xs'
                                                    : 'border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#121215] hover:border-zinc-300 dark:hover:border-zinc-700'
                                            }`}
                                        >
                                            {/* Left: Thumbnail & Info */}
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 shrink-0 flex items-center justify-center">
                                                    {d.image_urls && d.image_urls[0] ? (
                                                        <img
                                                            src={getImageUrl(d.image_urls[0], 'thumb')}
                                                            alt={d.name}
                                                            className="w-full h-full object-cover"
                                                        />
                                                    ) : (
                                                        <Laptop className="w-5 h-5 text-zinc-400" />
                                                    )}
                                                </div>

                                                <div className="min-w-0">
                                                    <h3 className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white truncate">
                                                        {d.name}
                                                    </h3>
                                                    <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                                                        Mã: {d.code || 'N/A'} • {d.location || 'Kho'}
                                                    </p>

                                                    {/* Stock pill */}
                                                    <div className="mt-1 flex items-center gap-2">
                                                        {isClassroom ? (
                                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
                                                                Dạy học
                                                            </span>
                                                        ) : isOutOfStock ? (
                                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                                                Hết hàng
                                                            </span>
                                                        ) : (
                                                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-mono">
                                                                Còn sẵn: {available}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Right: Stepper / Add button */}
                                            <div className="shrink-0">
                                                {isOutOfStock || isClassroom ? (
                                                    <button
                                                        disabled
                                                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 bg-zinc-100 dark:bg-zinc-800 cursor-not-allowed opacity-60"
                                                    >
                                                        Hết máy
                                                    </button>
                                                ) : inCartQty > 0 ? (
                                                    <div className="flex items-center gap-1.5 p-1 rounded-lg border border-blue-500/40 bg-blue-500/10">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateQty(d._id, inCartQty - 1, available)}
                                                            className="w-6 h-6 rounded-md bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 transition"
                                                        >
                                                            <Minus className="w-3 h-3" />
                                                        </button>
                                                        <span className="w-6 text-center font-bold text-xs text-blue-600 dark:text-blue-400 font-mono">
                                                            {inCartQty}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleUpdateQty(d._id, inCartQty + 1, available)}
                                                            className="w-6 h-6 rounded-md bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition"
                                                        >
                                                            <Plus className="w-3 h-3" />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleAddToCart(d._id, available)}
                                                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 border border-blue-600/40 hover:bg-blue-600 hover:text-white transition active:scale-95 flex items-center gap-1 shadow-2xs"
                                                    >
                                                        <Plus className="w-3.5 h-3.5" />
                                                        <span>Mượn</span>
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Sticky Bottom Bar (Shopee/Grab Style) */}
                        <div className="p-3 sm:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121215] flex items-center justify-between gap-3 shrink-0 shadow-lg">
                            <div className="flex items-center gap-2.5">
                                <div className="relative">
                                    <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                                        <ShoppingBag className="w-5 h-5" />
                                    </div>
                                    {totalUnits > 0 && (
                                        <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-500 text-white font-bold text-[10px] flex items-center justify-center ring-2 ring-white dark:ring-zinc-900">
                                            {totalUnits}
                                        </span>
                                    )}
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-zinc-900 dark:text-white">
                                        {totalSelectedDevices > 0
                                            ? `Đã chọn ${totalSelectedDevices} loại máy (${totalUnits} thiết bị)`
                                            : 'Chưa chọn thiết bị nào'}
                                    </p>
                                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                        {totalSelectedDevices > 0 ? 'Bấm tiếp tục để chọn ngày nhận/trả' : 'Bấm "+ Mượn" để thêm vào giỏ'}
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                disabled={totalUnits === 0}
                                onClick={handleProceedToStep2}
                                className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md flex items-center gap-1.5 shrink-0"
                            >
                                <span>Tiếp Tục</span>
                                <ArrowRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}

                {/* =========================================================================
                    STEP 2: SCHEDULE & PURPOSE (1-CLICK SPEED CHECKOUT)
                   ========================================================================= */}
                {step === 2 && (
                    <div className="flex-1 flex flex-col min-h-0">
                        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                            {/* Selected Items Summary Strip */}
                            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/80 dark:border-zinc-800">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                                        <ShoppingBag className="w-3.5 h-3.5 text-blue-500" />
                                        <span>Thiết bị đã chọn ({totalUnits})</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setStep(1)}
                                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                                    >
                                        <ArrowLeft className="w-3 h-3" />
                                        <span>Đổi thiết bị</span>
                                    </button>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                    {Object.entries(cart).map(([id, qty]) => {
                                        const d = devices.find((item) => item._id === id);
                                        return (
                                            <div
                                                key={id}
                                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-2"
                                            >
                                                <span>{d?.name || 'Thiết bị'}</span>
                                                <span className="px-1.5 py-0.2 rounded font-bold bg-blue-500/15 text-blue-600 dark:text-blue-400 text-[11px]">
                                                    x{qty}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleUpdateQty(id, 0, 0)}
                                                    className="text-zinc-400 hover:text-rose-500"
                                                >
                                                    <Trash2 className="w-3 h-3" />
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* MSSV / MSNV (If not set) */}
                            {!user?.identity_id && (
                                <div className="space-y-1.5">
                                    <label className="block text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                        Mã Định Danh (MSSV hoặc MSNV) <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={identityId}
                                        onChange={(e) => setIdentityId(e.target.value)}
                                        placeholder="Ví dụ: 21000123"
                                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
                                    />
                                    <p className="text-[11px] text-zinc-500">Mã này sẽ được lưu vào hồ sơ để nhận máy.</p>
                                </div>
                            )}

                            {/* 1-Click Pickup Time */}
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-blue-500" />
                                    <span>Thời Gian Nhận Thiết Bị</span>
                                </label>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => applyPickupPreset('now')}
                                        className="py-1.5 px-2.5 rounded-lg border text-xs font-medium transition hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
                                    >
                                        ⚡ Bây giờ
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyPickupPreset('morning')}
                                        className="py-1.5 px-2.5 rounded-lg border text-xs font-medium transition hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
                                    >
                                        Sáng nay (08:00)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyPickupPreset('afternoon')}
                                        className="py-1.5 px-2.5 rounded-lg border text-xs font-medium transition hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
                                    >
                                        Chiều nay (13:30)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyPickupPreset('tomorrow_morning')}
                                        className="py-1.5 px-2.5 rounded-lg border text-xs font-medium transition hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
                                    >
                                        Sáng mai (08:00)
                                    </button>
                                </div>

                                <DatePicker
                                    showTime
                                    value={startDate}
                                    onChange={(val) => val && setStartDate(val)}
                                    format="DD/MM/YYYY HH:mm"
                                    className="w-full text-xs"
                                    placeholder="Hoặc chọn thời gian tùy chỉnh"
                                />
                            </div>

                            {/* 1-Click Expected Return Time */}
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                                    <span>Thời Gian Trả Dự Kiến</span>
                                </label>

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => applyDurationPreset('today')}
                                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                                            activeDurationPreset === 'today'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-blue-500'
                                        }`}
                                    >
                                        ⚡ Trong ngày (17:00)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyDurationPreset('overnight')}
                                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                                            activeDurationPreset === 'overnight'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-blue-500'
                                        }`}
                                    >
                                        🌙 Qua đêm (09:00 mai)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyDurationPreset('2days')}
                                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                                            activeDurationPreset === '2days'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-blue-500'
                                        }`}
                                    >
                                        📆 2 Ngày
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => applyDurationPreset('1week')}
                                        className={`py-2 px-2.5 rounded-lg border text-xs font-semibold transition ${
                                            activeDurationPreset === '1week'
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-blue-500'
                                        }`}
                                    >
                                        📅 1 Tuần
                                    </button>
                                </div>

                                <DatePicker
                                    showTime
                                    value={endDate}
                                    onChange={(val) => {
                                        if (val) {
                                            setEndDate(val);
                                            setActiveDurationPreset('custom');
                                        }
                                    }}
                                    format="DD/MM/YYYY HH:mm"
                                    className="w-full text-xs"
                                    placeholder="Hoặc chọn ngày giờ trả tùy chỉnh"
                                />
                            </div>

                            {/* 1-Click Purpose Presets */}
                            <div className="space-y-2">
                                <label className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 flex items-center justify-between">
                                    <span>Mục Đích Mượn Thiết Bị <span className="text-rose-500">*</span></span>
                                    <span className="text-[11px] font-normal text-zinc-400">Chọn nhanh hoặc gõ thêm</span>
                                </label>

                                <div className="flex flex-wrap gap-1.5">
                                    {PURPOSE_PRESETS.map((preset) => (
                                        <button
                                            key={preset}
                                            type="button"
                                            onClick={() => setPurpose(preset)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition border ${
                                                purpose === preset
                                                    ? 'bg-blue-50 text-blue-600 border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                                                    : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                                            }`}
                                        >
                                            {preset}
                                        </button>
                                    ))}
                                </div>

                                <textarea
                                    required
                                    rows={2}
                                    value={purpose}
                                    onChange={(e) => setPurpose(e.target.value)}
                                    placeholder="Nhập lý do sử dụng thiết bị (ví dụ: quay video bài tập nhóm môn Truyền Thông)..."
                                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-blue-500"
                                />
                            </div>

                            {/* Important Guidelines Notice */}
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2.5">
                                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
                                <div className="space-y-0.5 text-[11px] leading-relaxed">
                                    <p className="font-bold">Lưu ý khi mượn thiết bị:</p>
                                    <p>• Giờ mở kho trả thiết bị: <strong>08:00 – 17:00</strong> từ Thứ 2 đến Thứ 6.</p>
                                    <p>• Vui lòng xuất trình thẻ sinh viên/nhân viên khi nhận thiết bị.</p>
                                </div>
                            </div>
                        </div>

                        {/* Sticky Bottom Actions */}
                        <div className="p-3 sm:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121215] flex items-center justify-between gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => setStep(1)}
                                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition flex items-center gap-1.5"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                <span>Quay Lại</span>
                            </button>

                            <button
                                type="button"
                                disabled={submitting || !purpose.trim() || totalUnits === 0}
                                onClick={handleSubmit}
                                className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition disabled:opacity-40 disabled:cursor-not-allowed shadow-md flex items-center gap-2"
                            >
                                {submitting ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Đang gửi yêu cầu...</span>
                                    </>
                                ) : (
                                    <>
                                        <span>Gửi Yêu Cầu Mượn ({totalUnits})</span>
                                        <Sparkles className="w-3.5 h-3.5" />
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                )}

                {/* =========================================================================
                    STEP 3: SUCCESS CONFIRMATION
                   ========================================================================= */}
                {step === 3 && (
                    <div className="p-6 sm:p-8 text-center space-y-4 flex flex-col items-center justify-center my-auto">
                        <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30 shadow-xs">
                            <CheckCircle2 className="w-8 h-8" />
                        </div>

                        <div className="space-y-1">
                            <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                                Đã Gửi Yêu Cầu Mượn Thành Công!
                            </h3>
                            <p className="text-xs text-zinc-600 dark:text-zinc-300 max-w-md mx-auto">
                                Yêu cầu của bạn đã được chuyển đến ban quản lý kho duyệt. Bạn sẽ nhận được thông báo ngay khi yêu cầu được phê duyệt.
                            </p>
                        </div>

                        <div className="w-full max-w-sm p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-left text-xs space-y-1.5 font-medium">
                            <div className="flex justify-between">
                                <span className="text-zinc-500">Số lượng:</span>
                                <span className="font-bold text-zinc-900 dark:text-white">{totalUnits} thiết bị</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-zinc-500">Nhận lúc:</span>
                                <span className="font-mono text-zinc-800 dark:text-zinc-200">{startDate.format('DD/MM/YYYY HH:mm')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-zinc-500">Hạn trả:</span>
                                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{endDate.format('DD/MM/YYYY HH:mm')}</span>
                            </div>
                        </div>

                        <div className="pt-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition shadow-sm"
                            >
                                Đóng & Xem Danh Sách Mượn
                            </button>
                        </div>
                    </div>
                )}
                    </>
                )}
            </div>
        </div>
    );
};

export default BorrowWizardModal;
