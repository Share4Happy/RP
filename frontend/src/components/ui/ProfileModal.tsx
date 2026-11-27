import React, { useState, useEffect } from 'react';
import { X, User, Mail, Phone, CreditCard, Shield, Check, Loader2, Camera, GraduationCap, Building2, BookOpen } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import api from '../../services/api';
import { useQueryClient } from '@tanstack/react-query';
import { compressImageFile } from '../../lib/imageCompressor';

interface ProfileModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose }) => {
    const { user: currentUser, setUser } = useAuthStore();
    const queryClient = useQueryClient();

    const [fullName, setFullName] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [identityId, setIdentityId] = useState('');
    const [studentClass, setStudentClass] = useState('');
    const [major, setMajor] = useState('');
    const [faculty, setFaculty] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [loading, setLoading] = useState(false);
    const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [backupPassword, setBackupPassword] = useState('');
    const [savingBackupPw, setSavingBackupPw] = useState(false);
    const [backupPwSuccess, setBackupPwSuccess] = useState(false);

    useEffect(() => {
        if (currentUser) {
            setFullName(currentUser.full_name || '');
            setPhoneNumber(currentUser.phone_number || '');
            setIdentityId(currentUser.identity_id || '');
            setStudentClass(currentUser.student_class || '');
            setMajor(currentUser.major || '');
            setFaculty(currentUser.faculty || '');

            setAvatarUrl(currentUser.avatar_url || currentUser.avatarUrl || '');
            setStatusMsg(null);
            setBackupPassword('');
            setBackupPwSuccess(false);
        }
    }, [currentUser, isOpen]);

    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [isOpen]);

    if (!isOpen || !currentUser) return null;

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingAvatar(true);
        try {
            const compressed = await compressImageFile(file, { maxDimension: 400, quality: 0.85 });
            const formData = new FormData();
            formData.append('file', compressed);
            const res = await api.post('/upload/', formData);
            if (res.data?.url) {
                setAvatarUrl(res.data.url);
            }
        } catch (err) {
            console.error('Avatar upload error:', err);
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleSetBackupPassword = async () => {
        if (backupPassword.length < 6) return;
        setSavingBackupPw(true);
        try {
            await api.post('/auth/set-backup-password/', { new_password: backupPassword });
            setBackupPwSuccess(true);
            setBackupPassword('');
            setTimeout(() => setBackupPwSuccess(false), 3000);
        } catch (err: any) {
            setStatusMsg({
                type: 'error',
                text: err.response?.data?.detail || 'Không thể đặt mật khẩu dự phòng',
            });
        } finally {
            setSavingBackupPw(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setStatusMsg(null);

        try {
            const res = await api.put('users/me/', {
                email: currentUser.email,
                full_name: fullName.trim(),
                phone_number: phoneNumber.trim(),
                identity_id: identityId.trim(),
                student_class: studentClass.trim() || undefined,
                major: major.trim() || undefined,
                faculty: faculty.trim() || undefined,
                avatar_url: avatarUrl || undefined,
            });

            if (res.data) {
                const updatedUser = { ...res.data, _id: res.data.id || res.data._id };
                setUser(updatedUser);
            }

            setStatusMsg({ type: 'success', text: 'Cập nhật hồ sơ thành công!' });
            queryClient.invalidateQueries({ queryKey: ['users-list'] });
            queryClient.invalidateQueries({ queryKey: ['borrows'] });
            setTimeout(() => {
                onClose();
            }, 1000);
        } catch (error: any) {
            const detail = error.response?.data?.detail;
            const errMsg = Array.isArray(detail) ? detail[0]?.msg : detail;
            setStatusMsg({
                type: 'error',
                text: errMsg || error.response?.data?.message || 'Cập nhật thất bại. Vui lòng thử lại!',
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto"
            onClick={onClose}
        >
            <div
                className="relative w-full max-w-lg bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] max-h-[92dvh] my-auto"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between shrink-0 bg-white/95 dark:bg-[#121215]/95 backdrop-blur-xs z-10">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="relative group shrink-0">
                            {avatarUrl ? (
                                <img
                                    src={avatarUrl}
                                    alt="Avatar"
                                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shadow-xs"
                                />
                            ) : (
                                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-bold flex items-center justify-center text-lg">
                                    {currentUser.full_name?.charAt(0) || currentUser.email?.charAt(0) || 'U'}
                                </div>
                            )}
                            <label className="absolute -bottom-1 -right-1 p-1 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-full shadow cursor-pointer hover:bg-zinc-100 transition">
                                <Camera className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleAvatarUpload}
                                    className="hidden"
                                    disabled={uploadingAvatar}
                                />
                            </label>
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                                    {currentUser.full_name || 'Hồ Sơ Cá Nhân'}
                                </h3>
                                {currentUser.is_priority && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 shrink-0">
                                        ⭐ Ưu tiên
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-xs text-zinc-500 font-mono truncate max-w-[140px] sm:max-w-none">{currentUser.email}</span>
                                <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 shrink-0">
                                    {currentUser.role || 'User'}
                                </span>
                            </div>
                            {uploadingAvatar && <span className="text-[10px] text-blue-500">Đang tải ảnh...</span>}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition shrink-0 ml-2"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Form */}
                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    {/* Scrollable Body */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 overscroll-contain">
                        {statusMsg && (
                            <div
                                className={`p-3 rounded-lg text-xs flex items-center gap-2 border ${statusMsg.type === 'success'
                                    ? 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100 border-zinc-300 dark:border-zinc-700'
                                    : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-900 dark:text-zinc-100 border-zinc-400 dark:border-zinc-600'
                                    }`}
                            >
                                {statusMsg.type === 'success' ? <Check className="w-4 h-4 shrink-0" /> : <Shield className="w-4 h-4 shrink-0" />}
                                <span>{statusMsg.text}</span>
                            </div>
                        )}

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Họ và Tên
                            </label>
                            <div className="relative">
                                <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    required
                                    value={fullName}
                                    onChange={(e) => setFullName(e.target.value)}
                                    placeholder="Nguyễn Văn A"
                                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 text-sm transition"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Số Điện Thoại
                                </label>
                                <div className="relative">
                                    <Phone className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={phoneNumber}
                                        onChange={(e) => setPhoneNumber(e.target.value)}
                                        placeholder="0901234567"
                                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 text-sm transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Mã Sinh Viên / MSNV / MSGV
                                </label>
                                <div className="relative">
                                    <CreditCard className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={identityId}
                                        onChange={(e) => setIdentityId(e.target.value)}
                                        placeholder="VD: 21110001 hoặc GV0123"
                                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 text-sm transition"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Đối tượng phân loại */}
                        <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div>
                                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider block">
                                    Phân Loại Đối Tượng
                                </span>
                                <p className="text-[11px] text-zinc-400 mt-0.5">
                                    Mặc định Sinh viên. Mã GV/NV tự động là Giảng viên. Chỉ Admin mới có quyền cập nhật.
                                </p>
                            </div>
                            {(() => {
                                const cleanId = identityId.trim().toUpperCase();
                                const isLecturer = cleanId.startsWith('GV') || cleanId.startsWith('NV') || 
                                                   (currentUser.user_type || '').toLowerCase().includes('giảng viên') || 
                                                   (currentUser.user_type || '').toLowerCase().includes('gv');
                                return (
                                    <span className={`px-2.5 py-1 rounded-md text-xs font-bold shrink-0 self-start sm:self-auto ${
                                        isLecturer
                                            ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800'
                                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                                    }`}>
                                        {isLecturer ? '🎓 Giảng Viên (Ưu tiên)' : '👨‍🎓 Sinh Viên'}
                                    </span>
                                );
                            })()}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Lớp
                                </label>
                                <div className="relative">
                                    <GraduationCap className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={studentClass}
                                        onChange={(e) => setStudentClass(e.target.value)}
                                        placeholder="Nhập tên lớp của bạn (VD: 21DPT01...)"
                                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 text-sm transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Ngành Học
                                </label>
                                <div className="relative">
                                    <BookOpen className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        list="profile-majors-list"
                                        value={major}
                                        onChange={(e) => setMajor(e.target.value)}
                                        placeholder="Nhập ngành học (VD: Truyền thông đa phương tiện...)"
                                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 text-sm transition"
                                    />
                                    <datalist id="profile-majors-list">
                                        <option value="Truyền thông đa phương tiện" />
                                        <option value="Công nghệ thông tin" />
                                        <option value="Thiết kế đồ họa" />
                                        <option value="Kỹ thuật phần mềm" />
                                        <option value="Khoa học dữ liệu" />
                                    </datalist>
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Khoa
                                </label>
                                <div className="relative">
                                    <Building2 className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        list="profile-faculties-list"
                                        value={faculty}
                                        onChange={(e) => setFaculty(e.target.value)}
                                        placeholder="Nhập tên khoa trực thuộc..."
                                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 text-sm transition"
                                    />
                                    <datalist id="profile-faculties-list">
                                        <option value="Khoa CNTT & Truyền thông" />
                                        <option value="Khoa Mỹ thuật ứng dụng" />
                                        <option value="Khoa Kinh tế & Quản trị" />
                                    </datalist>
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Email Tài Khoản
                            </label>
                            <div className="relative">
                                <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="email"
                                    disabled
                                    value={currentUser.email}
                                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800/40 text-zinc-500 dark:text-zinc-400 text-sm cursor-not-allowed font-mono"
                                />
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-1">Email được đồng bộ qua S4H Auth.</p>
                        </div>

                        {/* Local Backup Password Block */}
                        <div className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                                    Mật Khẩu Dự Phòng Nội Bộ
                                </span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 shrink-0">
                                    Khi cổng trường sập
                                </span>
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                Thiết lập mật khẩu này để luôn đăng nhập được vào hệ thống mượn trả thiết bị ngay cả khi server S4H bị gián đoạn.
                            </p>
                            <div className="flex gap-2 pt-1">
                                <input
                                    type="password"
                                    value={backupPassword}
                                    onChange={(e) => setBackupPassword(e.target.value)}
                                    placeholder="Nhập mật khẩu dự phòng mới (≥ 6 ký tự)"
                                    className="flex-1 min-w-0 px-3 py-2 sm:py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500"
                                />
                                <button
                                    type="button"
                                    onClick={handleSetBackupPassword}
                                    disabled={savingBackupPw || backupPassword.length < 6}
                                    className="px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition shrink-0"
                                >
                                    {savingBackupPw ? 'Đang lưu...' : 'Lưu MK'}
                                </button>
                            </div>
                            {backupPwSuccess && (
                                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-1">
                                    <Check className="w-3.5 h-3.5" /> Đã lưu mật khẩu dự phòng thành công!
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Actions - Pinned Footer */}
                    <div className="px-5 sm:px-6 py-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-2.5 shrink-0 bg-zinc-50/95 dark:bg-zinc-900/95 backdrop-blur-xs">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 transition"
                        >
                            Hủy
                        </button>
                        <button
                            type="submit"
                            disabled={loading}
                            className="px-5 py-2 rounded-lg text-xs font-semibold text-white dark:text-zinc-900 bg-zinc-900 dark:bg-zinc-100 hover:bg-zinc-800 dark:hover:bg-white active:scale-95 flex items-center gap-1.5 transition disabled:opacity-50 shadow-xs"
                        >
                            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                            <span>Lưu thay đổi</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

