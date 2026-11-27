import React, { useState } from 'react';
import { Modal, App } from 'antd';
import {
    AlertTriangle,
    X,
    Check,
    Laptop,
    Sparkles,
    Trash2,
} from 'lucide-react';
import api from '../../services/api';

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
    user_id?: string;
    user_full_name?: string;
    user_identity_id?: string;
    devices?: RequestData[];
    ids?: string[];
    group_id?: string;
    quantity?: number;
}

interface Device {
    name: string;
    code?: string;
    image_urls?: string[];
}

interface ManagerCancelModalProps {
    open: boolean;
    onClose: () => void;
    onSuccess: () => void;
    requestsToCancel: Array<RequestData & { devices?: RequestData[]; ids?: string[] }>;
    deviceMap: Record<string, Device>;
}

const CANCEL_REASONS = [
    {
        id: 'maintenance',
        label: 'Thiết bị hỏng / cần bảo trì đột xuất',
        desc: 'Thiết bị phát sinh lỗi kỹ thuật hoặc cần kiểm tra gấp',
    },
    {
        id: 'no_show',
        label: 'Sinh viên không đến nhận thiết bị',
        desc: 'Đã quá thời gian hẹn nhận nhưng sinh viên không liên hệ',
    },
    {
        id: 'user_changed_mind',
        label: 'Sinh viên đổi ý / không còn nhu cầu',
        desc: 'Sinh viên đã báo hủy trực tiếp hoặc qua tin nhắn',
    },
    {
        id: 'lab_priority',
        label: 'Ưu tiên đột xuất cho sự kiện / phòng Lab',
        desc: 'Khoa hoặc phòng Lab cần dùng máy cho hoạt động ưu tiên',
    },
    {
        id: 'invalid_info',
        label: 'Thông tin mượn không hợp lệ',
        desc: 'Sai thông tin MSSV, mục đích mượn không phù hợp',
    },
];

export const ManagerCancelModal: React.FC<ManagerCancelModalProps> = ({
    open,
    onClose,
    onSuccess,
    requestsToCancel,
    deviceMap,
}) => {
    const { message } = App.useApp();
    const [selectedReason, setSelectedReason] = useState<string>(CANCEL_REASONS[0].label);
    const [customReason, setCustomReason] = useState<string>('');
    const [loading, setLoading] = useState<boolean>(false);

    // Flatten all items being cancelled
    const allItems = React.useMemo(() => {
        return requestsToCancel.flatMap(r => r.devices || [r]);
    }, [requestsToCancel]);

    const totalCount = allItems.length;

    // Collect distinct borrowers
    const borrowers = React.useMemo(() => {
        const set = new Set<string>();
        requestsToCancel.forEach(r => {
            const name = r.user_full_name || 'Sinh viên';
            const mssv = r.user_identity_id ? ` (${r.user_identity_id})` : '';
            set.add(`${name}${mssv}`);
        });
        return Array.from(set);
    }, [requestsToCancel]);

    const handleConfirmCancel = async () => {
        if (requestsToCancel.length === 0) return;

        const finalReason = customReason.trim()
            ? `${selectedReason}: ${customReason.trim()}`
            : selectedReason;

        if (!finalReason.trim()) {
            message.warning('Vui lòng chọn hoặc nhập lý do hủy đơn mượn!');
            return;
        }

        setLoading(true);
        try {
            const realIds = requestsToCancel.flatMap(r => r.ids || [r._id]);

            await api.post('/borrow/cancel-by-manager/', {
                ids: realIds,
                reason: finalReason,
            });

            message.success(`Đã hủy thành công ${totalCount} đơn mượn và hoàn trả thiết bị về kho!`);
            onSuccess();
            onClose();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Hủy đơn mượn thất bại. Vui lòng thử lại!');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal
            open={open}
            onCancel={onClose}
            footer={null}
            centered
            width={600}
            destroyOnHidden
            className="manager-cancel-modal"
            styles={{
                body: {
                    padding: 0,
                    overflow: 'hidden',
                },
            }}
        >
            <div className="bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800/80 flex items-center justify-between bg-rose-50/50 dark:bg-rose-950/20">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-rose-600/10 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                                Hủy Yêu Cầu Mượn Thiết Bị
                                <span className="text-xs px-2 py-0.5 rounded-full font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                    Quản lý
                                </span>
                            </h3>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                Đơn mượn sẽ bị hủy và thiết bị sẽ được hoàn về kho ngay lập tức
                            </p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="p-6 overflow-y-auto space-y-5 flex-1">
                    {/* Borrower & Devices Info */}
                    <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800">
                        <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
                            Thông tin người mượn: <span className="text-zinc-900 dark:text-zinc-100 font-bold">{borrowers.join(', ')}</span>
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-2 pr-1">
                            {allItems.map((item, idx) => {
                                const device = deviceMap[item.device_id];
                                const imageUrl = device?.image_urls?.[0];
                                return (
                                    <div
                                        key={item._id || idx}
                                        className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800"
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            {imageUrl ? (
                                                <img
                                                    src={getImageUrl(imageUrl, 'thumb')}
                                                    alt={device?.name}
                                                    className="w-8 h-8 rounded-md object-cover bg-zinc-100 dark:bg-zinc-800 shrink-0"
                                                />
                                            ) : (
                                                <div className="w-8 h-8 rounded-md bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 shrink-0">
                                                    <Laptop className="w-4 h-4" />
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                                    {device?.name || 'Thiết bị'}
                                                </div>
                                                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                                    {device?.code || 'N/A'} • SL: {item.quantity || 1}
                                                </div>
                                            </div>
                                        </div>
                                        <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950 px-2 py-0.5 rounded">
                                            Sẽ hủy
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Reason Presets */}
                    <div>
                        <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                            Chọn lý do hủy yêu cầu (1 Chạm)
                        </div>
                        <div className="space-y-2">
                            {CANCEL_REASONS.map(r => {
                                const isSelected = selectedReason === r.label;
                                return (
                                    <button
                                        type="button"
                                        key={r.id}
                                        onClick={() => setSelectedReason(r.label)}
                                        className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-3 ${
                                            isSelected
                                                ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300 ring-2 ring-rose-500/30 font-medium'
                                                : 'border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-white dark:bg-zinc-900/40 text-zinc-700 dark:text-zinc-300'
                                        }`}
                                    >
                                        <div className="min-w-0">
                                            <div className="text-xs font-semibold">{r.label}</div>
                                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{r.desc}</div>
                                        </div>
                                        {isSelected && (
                                            <Check className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Custom Reason Input */}
                    <div>
                        <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-1.5">
                            Chi tiết bổ sung (tùy chọn)
                        </label>
                        <textarea
                            rows={3}
                            placeholder="Ghi chú thêm lý do hủy nếu cần (ví dụ: máy bị rơi vỡ màn hình trong tiết học sáng nay)..."
                            value={customReason}
                            onChange={e => setCustomReason(e.target.value)}
                            className="w-full text-xs p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-rose-500"
                        />
                    </div>
                </div>

                {/* Footer */}
                <div className="p-4 border-t border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="px-4 py-2.5 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition"
                    >
                        Quay lại
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirmCancel}
                        disabled={loading || totalCount === 0}
                        className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:scale-[0.98] transition shadow-md shadow-rose-600/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Đang xử lý hủy...
                            </>
                        ) : (
                            <>
                                <Trash2 className="w-4 h-4" />
                                Xác Nhận Hủy ({totalCount} đơn mượn)
                            </>
                        )}
                    </button>
                </div>
            </div>
        </Modal>
    );
};
