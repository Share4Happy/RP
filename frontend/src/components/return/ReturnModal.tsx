import React, { useState } from 'react';
import { Modal, Upload, App } from 'antd';
import type { UploadFile } from 'antd';
import {
    Camera,
    CheckCircle2,
    AlertTriangle,
    Wrench,
    Sparkles,
    ShieldCheck,
    Check,
    X,
    FileText,
} from 'lucide-react';
import api from '../../services/api';
import { compressImageFile } from '../../lib/imageCompressor';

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
    user_id: string;
    user_full_name?: string;
    user_identity_id?: string;
    expected_return_date?: string;
    devices?: RequestData[];
    ids?: string[];
    group_id?: string;
}

interface Device {
    _id: string;
    name: string;
    code?: string;
    image_urls?: string[];
}

interface ReturnModalProps {
    open: boolean;
    onClose: () => void;
    onSuccess: () => void;
    requestsToReturn: Array<RequestData & { devices: RequestData[]; ids: string[] }>;
    deviceMap: Record<string, Device>;
}

const CONDITION_PRESETS = [
    {
        id: 'perfect',
        label: 'Hoàn hảo / Bình thường',
        desc: 'Thiết bị hoạt động tốt, không trầy xước, đầy đủ phụ kiện',
        icon: CheckCircle2,
        badgeColor: 'emerald',
        colorClass: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    },
    {
        id: 'minor',
        label: 'Trầy xước nhẹ / Bụi bẩn',
        desc: 'Vẫn sử dụng bình thường, có hao mòn ngoại quan nhẹ',
        icon: AlertTriangle,
        badgeColor: 'amber',
        colorClass: 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10',
    },
    {
        id: 'damaged',
        label: 'Lỗi / Cần sửa chữa',
        desc: 'Có dấu hiệu hỏng hóc, chập chờn hoặc thiếu phụ kiện quan trọng',
        icon: Wrench,
        badgeColor: 'rose',
        colorClass: 'text-rose-600 dark:text-rose-400 border-rose-500/40 bg-rose-500/10',
    },
];

const NOTE_PRESETS = [
    '✨ Đầy đủ dây cáp & sạc',
    '🔋 Pin còn trên 80%',
    '🧼 Đã lau chùi sạch sẽ',
    '📦 Đã cất gọn vào túi đựng',
    '💾 Đã format / xóa dữ liệu cá nhân',
];

export const ReturnModal: React.FC<ReturnModalProps> = ({
    open,
    onClose,
    onSuccess,
    requestsToReturn,
    deviceMap,
}) => {
    const { message } = App.useApp();
    const [condition, setCondition] = useState<string>('perfect');
    const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
    const [customNote, setCustomNote] = useState<string>('');
    const [fileList, setFileList] = useState<UploadFile[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const locationRef = React.useRef<string>('');

    // Pre-fetch geolocation in background as soon as modal opens (0ms blocking on submit)
    React.useEffect(() => {
        if (!open) return;
        if (typeof navigator !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    locationRef.current = `${pos.coords.latitude},${pos.coords.longitude}`;
                },
                () => {},
                { timeout: 5000, maximumAge: 60000, enableHighAccuracy: false }
            );
        }
    }, [open]);

    // Flatten all items being returned
    const allItems = React.useMemo(() => {
        return requestsToReturn.flatMap(r => r.devices || [r]);
    }, [requestsToReturn]);

    const totalCount = allItems.length;

    const toggleNote = (preset: string) => {
        setSelectedNotes(prev =>
            prev.includes(preset) ? prev.filter(n => n !== preset) : [...prev, preset]
        );
    };

    const handleConfirm = async () => {
        if (requestsToReturn.length === 0) return;
        setLoading(true);

        try {
            // 1. Get location (instant from ref, fallback to 300ms race max)
            let location = locationRef.current;
            if (!location && typeof navigator !== 'undefined' && navigator.geolocation) {
                try {
                    const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
                        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 300 });
                    });
                    location = `${pos.coords.latitude},${pos.coords.longitude}`;
                } catch {
                    // Ignore location errors without delaying submission
                }
            }

            // 2. Compress and upload images if attached
            let uploadedUrls: string[] = [];
            if (fileList.length > 0) {
                uploadedUrls = await Promise.all(
                    fileList.map(async f => {
                        const rawFile = f.originFileObj as File;
                        const fileToUpload = rawFile ? await compressImageFile(rawFile) : rawFile;
                        const formData = new FormData();
                        formData.append('file', fileToUpload);
                        const res = await api.post<{ url: string }>('/upload/', formData, {
                            headers: { 'Content-Type': 'multipart/form-data' },
                        });
                        return res.data.url;
                    })
                );
            }

            // 3. Compile notes
            const condObj = CONDITION_PRESETS.find(c => c.id === condition);
            const notesArray: string[] = [];
            if (condObj) notesArray.push(`[Tình trạng: ${condObj.label}]`);
            if (selectedNotes.length > 0) notesArray.push(`Chi tiết: ${selectedNotes.join(', ')}`);
            if (customNote.trim()) notesArray.push(`Ghi chú thêm: ${customNote.trim()}`);
            const finalNote = notesArray.join(' | ');

            // 4. Collect all real IDs
            const realIds = requestsToReturn.flatMap(r => r.ids || [r._id]);

            const payload = {
                ids: realIds,
                return_images: uploadedUrls.length > 0 ? uploadedUrls : undefined,
                checkout_location: location || undefined,
                notes: finalNote || undefined,
            };

            await api.put('borrow/return/bulk/', payload);

            message.success(`Đã trả thành công ${totalCount} thiết bị! Email xác nhận đã được gửi.`);
            onClose();
            onSuccess();
        } catch (err: any) {
            message.error(err.response?.data?.detail || 'Trả thiết bị thất bại. Vui lòng thử lại.');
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
            width={640}
            destroyOnHidden
            className="return-wizard-modal"
            styles={{
                body: {
                    padding: 0,
                    overflow: 'hidden',
                },
            }}
        >
            <div className="bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col max-h-[90vh]">
                {/* Header */}
                <div className="px-6 py-4 border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center justify-between bg-zinc-50/70 dark:bg-zinc-900/40">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400 flex items-center justify-center">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-base font-semibold text-zinc-900 dark:text-white flex items-center gap-2">
                                Xác Nhận Hoàn Trả Thiết Bị
                                <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                                    {totalCount} món
                                </span>
                            </h3>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                Kiểm tra nhanh tình trạng và hoàn tất trả về kho phòng Lab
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

                {/* Scrollable Body */}
                <div className="p-6 overflow-y-auto space-y-5 flex-1">
                    {/* Device list preview */}
                    <div>
                        <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
                            Danh sách thiết bị hoàn trả
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                            {allItems.map((item, idx) => {
                                const device = deviceMap[item.device_id];
                                const imageUrl = device?.image_urls?.[0];
                                return (
                                    <div
                                        key={item._id || idx}
                                        className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            {imageUrl ? (
                                                <img
                                                    src={getImageUrl(imageUrl, 'thumb')}
                                                    alt={device?.name}
                                                    className="w-11 h-11 rounded-lg object-cover bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0"
                                                />
                                            ) : (
                                                <div className="w-11 h-11 rounded-lg bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 shrink-0">
                                                    <FileText className="w-5 h-5" />
                                                </div>
                                            )}
                                            <div className="min-w-0">
                                                <div className="font-medium text-sm text-zinc-900 dark:text-zinc-100 truncate">
                                                    {device?.name || 'Thiết bị'}
                                                </div>
                                                <div className="flex items-center gap-2 mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                                                    {device?.code && (
                                                        <span className="font-mono bg-zinc-200/60 dark:bg-zinc-800 px-1.5 py-0.2 rounded text-[11px]">
                                                            {device.code}
                                                        </span>
                                                    )}
                                                    {item.user_full_name && (
                                                        <span>• Người mượn: {item.user_full_name}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <span className="shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 px-2 py-0.5 rounded-md">
                                            Trả kho
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Condition 1-click presets */}
                    <div>
                        <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                            Đánh giá tình trạng thiết bị (1 Chạm)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {CONDITION_PRESETS.map(preset => {
                                const IconComponent = preset.icon;
                                const isSelected = condition === preset.id;
                                return (
                                    <button
                                        type="button"
                                        key={preset.id}
                                        onClick={() => setCondition(preset.id)}
                                        className={`p-3 rounded-xl border text-left transition relative flex flex-col justify-between ${
                                            isSelected
                                                ? 'border-blue-600 bg-blue-500/10 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/30'
                                                : 'border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-white dark:bg-zinc-900/40 text-zinc-700 dark:text-zinc-300'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between w-full mb-1">
                                            <div className="flex items-center gap-1.5 font-medium text-xs">
                                                <IconComponent className="w-4 h-4" />
                                                {preset.label}
                                            </div>
                                            {isSelected && (
                                                <Check className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                            )}
                                        </div>
                                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight">
                                            {preset.desc}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Quick check chips */}
                    <div>
                        <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
                            Xác nhận nhanh phụ kiện & vệ sinh
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {NOTE_PRESETS.map(note => {
                                const isChecked = selectedNotes.includes(note);
                                return (
                                    <button
                                        type="button"
                                        key={note}
                                        onClick={() => toggleNote(note)}
                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition border flex items-center gap-1.5 ${
                                            isChecked
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                                : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-zinc-700'
                                        }`}
                                    >
                                        {isChecked && <Check className="w-3.5 h-3.5" />}
                                        {note}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Upload evidence images (Optional) */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                                <Camera className="w-3.5 h-3.5 text-zinc-400" />
                                Ảnh chụp minh chứng (Tùy chọn)
                            </span>
                            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {fileList.length}/3 ảnh
                            </span>
                        </div>
                        <Upload
                            listType="picture-card"
                            fileList={fileList}
                            onChange={({ fileList }) => setFileList(fileList)}
                            beforeUpload={() => false}
                            maxCount={3}
                            multiple
                            accept="image/*"
                            // @ts-ignore
                            capture="environment"
                        >
                            {fileList.length < 3 && (
                                <div className="text-center p-2 text-zinc-500 dark:text-zinc-400 hover:text-blue-500 transition">
                                    <Camera className="w-5 h-5 mx-auto mb-1 text-zinc-400 dark:text-zinc-500" />
                                    <div className="text-xs">Chụp / Tải ảnh</div>
                                </div>
                            )}
                        </Upload>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                            * Khuyến khích chụp khi thiết bị có dấu hiệu hao mòn hoặc lỗi cần lưu lại bằng chứng.
                        </div>
                    </div>

                    {/* Custom Note input */}
                    <div>
                        <input
                            type="text"
                            placeholder="Ghi chú thêm nếu có (ví dụ: gửi lại cho thầy An, sạc để ở bàn số 2)..."
                            value={customNote}
                            onChange={e => setCustomNote(e.target.value)}
                            className="w-full text-xs px-3 py-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                    </div>
                </div>

                {/* Footer sticky bar */}
                <div className="p-4 border-t border-zinc-200/70 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/40 flex items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="px-4 py-2.5 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition"
                    >
                        Hủy bỏ
                    </button>
                    <button
                        type="button"
                        onClick={handleConfirm}
                        disabled={loading || totalCount === 0}
                        className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 active:scale-[0.98] transition shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? (
                            <>
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                Đang xử lý...
                            </>
                        ) : (
                            <>
                                <CheckCircle2 className="w-4 h-4" />
                                Xác Nhận Trả ({totalCount} thiết bị)
                            </>
                        )}
                    </button>
                </div>
            </div>
        </Modal>
    );
};
