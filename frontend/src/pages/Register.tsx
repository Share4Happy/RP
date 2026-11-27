import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { User, Mail, Phone, Lock, Eye, EyeOff, ArrowRight, Loader2, Check, IdCard, GraduationCap, BookOpen, Building2 } from 'lucide-react';
import { authService } from '../services/auth.service';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export const Register: React.FC = () => {
    const navigate = useNavigate();
    const [fullName, setFullName] = useState('');
    const [phoneNumber, setPhoneNumber] = useState('');
    const [identityId, setIdentityId] = useState('');
    const [studentClass, setStudentClass] = useState('');
    const [major, setMajor] = useState('');
    const [faculty, setFaculty] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (password !== confirmPassword) {
            setError('Mật khẩu xác nhận không khớp.');
            return;
        }

        const phoneRegex = /(84|0[3|5|7|8|9])+([0-9]{8})\b/;
        if (!phoneRegex.test(phoneNumber.trim())) {
            setError('Số điện thoại không hợp lệ (cần 10 chữ số).');
            return;
        }

        setLoading(true);
        try {
            const nameParts = fullName.trim().split(/\s+/);
            const firstName = nameParts.pop() || '';
            const lastName = nameParts.join(' ') || '';

            const isLecturerId = identityId.trim().toUpperCase().startsWith('GV') || identityId.trim().toUpperCase().startsWith('NV');
            const effectiveUserType = isLecturerId ? 'Giảng viên' : 'Sinh viên';

            // Tự động kết nối đăng ký: ưu tiên S4H, tự động đăng ký nội bộ nếu S4H gián đoạn
            await authService.register({
                email: email.trim(),
                password,
                firstName,
                lastName,
                phone: phoneNumber.trim(),
                identity_id: identityId.trim() || undefined,
                student_class: studentClass.trim() || undefined,
                major: major.trim() || undefined,
                faculty: faculty.trim() || undefined,
                user_type: effectiveUserType,
            });

            setSuccess(true);
            setTimeout(() => {
                navigate('/login');
            }, 1500);
        } catch (err: any) {
            const msg = err.message || err.response?.data?.message || err.response?.data?.detail;
            setError(msg || 'Đăng ký thất bại. Vui lòng thử lại.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#fafafa] dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex flex-col justify-between p-4 sm:p-6 antialiased">
            {/* Topbar */}
            <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
                <Link to="/login" className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center text-white dark:text-zinc-900 font-black text-xs tracking-tighter">
                        RP
                    </div>
                    <span className="font-bold text-sm tracking-tight">DMS Pro</span>
                </Link>
                <ThemeToggle />
            </div>

            {/* Main Center Card */}
            <div className="w-full max-w-md mx-auto my-auto py-8">
                <div className="bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-xl">
                    <div className="mb-6 text-center">
                        <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                            Tạo tài khoản mới
                        </h1>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                            Đăng ký tài khoản để mượn và quản lý thiết bị
                        </p>
                    </div>

                    {error && (
                        <div className="mb-4 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {success && (
                        <div className="mb-4 p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>Đăng ký thành công! Đang chuyển hướng đến trang đăng nhập...</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-3.5">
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
                                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Số Điện Thoại
                            </label>
                            <div className="relative">
                                <Phone className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="tel"
                                    required
                                    value={phoneNumber}
                                    onChange={(e) => setPhoneNumber(e.target.value)}
                                    placeholder="0901234567"
                                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                MSSV / MSNV / MSGV <span className="text-zinc-400 font-normal lowercase">(Tùy chọn)</span>
                            </label>
                            <div className="relative">
                                <IdCard className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={identityId}
                                    onChange={(e) => setIdentityId(e.target.value)}
                                    placeholder="VD: SE170123"
                                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5 flex items-center justify-between">
                                    <span>Đối Tượng</span>
                                    <span className="text-[10px] text-zinc-400 font-normal lowercase">(Tự động)</span>
                                </label>
                                {(() => {
                                    const isLecturerId = identityId.trim().toUpperCase().startsWith('GV') || identityId.trim().toUpperCase().startsWith('NV');
                                    return (
                                        <>
                                            <div className={`w-full px-3 py-2.5 rounded-lg border text-xs font-semibold flex items-center justify-between transition ${
                                                isLecturerId
                                                    ? 'bg-purple-50 dark:bg-purple-950/30 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-300'
                                                    : 'bg-zinc-100/70 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                                            }`}>
                                                <span>{isLecturerId ? '🎓 Giảng viên' : '👨‍🎓 Sinh viên'}</span>
                                                <span className="text-[10px] px-1.5 py-0.5 rounded font-normal bg-zinc-200/80 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                                                    {isLecturerId ? 'Ưu tiên' : 'Mặc định'}
                                                </span>
                                            </div>
                                            <p className="text-[10px] text-zinc-400 mt-1 leading-tight">
                                                {isLecturerId 
                                                    ? 'Nhận diện Giảng viên theo tiền tố GV/NV'
                                                    : 'Mặc định Sinh viên. Mã GV/NV là Giảng viên'}
                                            </p>
                                        </>
                                    );
                                })()}
                            </div>
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Lớp <span className="text-zinc-400 font-normal lowercase">(Tùy chọn)</span>
                                </label>
                                <div className="relative">
                                    <GraduationCap className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        value={studentClass}
                                        onChange={(e) => setStudentClass(e.target.value)}
                                        placeholder="Nhập tên lớp của bạn..."
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 transition"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Ngành Học
                                </label>
                                <div className="relative">
                                    <BookOpen className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        list="register-majors-list"
                                        value={major}
                                        onChange={(e) => setMajor(e.target.value)}
                                        placeholder="Nhập ngành học..."
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 transition"
                                    />
                                    <datalist id="register-majors-list">
                                        <option value="Truyền thông đa phương tiện" />
                                        <option value="Công nghệ thông tin" />
                                        <option value="Thiết kế đồ họa" />
                                        <option value="Kỹ thuật phần mềm" />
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
                                        list="register-faculties-list"
                                        value={faculty}
                                        onChange={(e) => setFaculty(e.target.value)}
                                        placeholder="Nhập tên khoa..."
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 transition"
                                    />
                                    <datalist id="register-faculties-list">
                                        <option value="Khoa CNTT & Truyền thông" />
                                        <option value="Khoa Mỹ thuật ứng dụng" />
                                        <option value="Khoa Kinh tế & Quản trị" />
                                    </datalist>
                                </div>
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Email
                            </label>
                            <div className="relative">
                                <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="name@example.com"
                                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Mật Khẩu
                            </label>
                            <div className="relative">
                                <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                                >
                                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Xác Nhận Mật Khẩu
                            </label>
                            <div className="relative">
                                <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    required
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={loading || success}
                            className="w-full mt-2 py-2.5 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-white active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs"
                        >
                            {loading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <>
                                    <span>Đăng Ký Tài Khoản</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </>
                            )}
                        </button>
                    </form>

                    <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-800 text-center">
                        <p className="text-xs text-zinc-500">
                            Đã có tài khoản?{' '}
                            <Link to="/login" className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline">
                                Đăng nhập ngay
                            </Link>
                        </p>
                    </div>
                </div>
            </div>

            {/* Footer */}
            <div className="text-center text-[11px] text-zinc-400">
                © {new Date().getFullYear()} Device Management System.
            </div>
        </div>
    );
};

export default Register;
