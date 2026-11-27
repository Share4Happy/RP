import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, Lock, KeyRound, ArrowRight, Loader2, Check } from 'lucide-react';
import { authService } from '../services/auth.service';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export const ForgotPassword: React.FC = () => {
    const navigate = useNavigate();
    const [currentStep, setCurrentStep] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMsg, setSuccessMsg] = useState<string | null>(null);

    const [email, setEmail] = useState('');
    const [token, setToken] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const handleSendCode = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            await authService.forgotPassword(email.trim());
            setSuccessMsg('Mã xác nhận 6 số đã được gửi tới email của bạn!');
            setCurrentStep(1);
        } catch (err: any) {
            setError(err.response?.data?.message || err.response?.data?.detail || 'Gửi mã thất bại. Vui lòng kiểm tra lại email.');
        } finally {
            setLoading(false);
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (newPassword !== confirmPassword) {
            setError('Mật khẩu mới không khớp.');
            return;
        }

        if (token.trim().length !== 6) {
            setError('Mã xác nhận cần đủ 6 chữ số.');
            return;
        }

        setLoading(true);
        try {
            await authService.resetPassword({
                email: email.trim(),
                code: token.trim(),
                newPassword,
            });

            setSuccessMsg('Đặt lại mật khẩu thành công! Đang chuyển hướng...');
            setTimeout(() => {
                navigate('/login');
            }, 1500);
        } catch (err: any) {
            const msg = err.response?.data?.message || err.response?.data?.detail;
            setError(msg || 'Đặt lại mật khẩu thất bại. Vui lòng kiểm tra lại mã xác nhận.');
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
                            Khôi phục tài khoản
                        </h1>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                            {currentStep === 0 ? 'Nhập email để nhận mã xác nhận 6 số' : 'Nhập mã xác nhận và mật khẩu mới'}
                        </p>
                    </div>

                    {/* Step indicator */}
                    <div className="flex items-center justify-center gap-2 mb-6">
                        <div className={`h-1.5 w-12 rounded-full transition-colors ${currentStep === 0 ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-zinc-300 dark:bg-zinc-700'}`} />
                        <div className={`h-1.5 w-12 rounded-full transition-colors ${currentStep === 1 ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-zinc-300 dark:bg-zinc-700'}`} />
                    </div>

                    {error && (
                        <div className="mb-4 p-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/80 text-xs text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    {successMsg && (
                        <div className="mb-4 p-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800/80 text-xs text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                            <Check className="w-4 h-4 shrink-0" />
                            <span>{successMsg}</span>
                        </div>
                    )}

                    {currentStep === 0 ? (
                        <form onSubmit={handleSendCode} className="space-y-4">
                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Email Tài Khoản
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

                            <button
                                type="submit"
                                disabled={loading}
                                className="w-full mt-2 py-2.5 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-white active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs"
                            >
                                {loading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <>
                                        <span>Gửi Mã Xác Nhận</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </>
                                )}
                            </button>

                            <div className="text-center">
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(1)}
                                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                                >
                                    Tôi đã có mã xác nhận →
                                </button>
                            </div>
                        </form>
                    ) : (
                        <form onSubmit={handleResetPassword} className="space-y-4">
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
                                    Mã Xác Nhận (6 Số)
                                </label>
                                <div className="relative">
                                    <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="text"
                                        required
                                        maxLength={6}
                                        value={token}
                                        onChange={(e) => setToken(e.target.value)}
                                        placeholder="123456"
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm tracking-widest text-center font-mono placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Mật Khẩu Mới
                                </label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="password"
                                        required
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        placeholder="••••••••"
                                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500 dark:focus:border-zinc-500 transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1.5">
                                    Xác Nhận Mật Khẩu
                                </label>
                                <div className="relative">
                                    <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="password"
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
                                disabled={loading}
                                className="w-full mt-2 py-2.5 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-white active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs"
                            >
                                {loading ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                    <>
                                        <span>Đặt Lại Mật Khẩu</span>
                                        <ArrowRight className="w-3.5 h-3.5" />
                                    </>
                                )}
                            </button>

                            <div className="text-center">
                                <button
                                    type="button"
                                    onClick={() => setCurrentStep(0)}
                                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                                >
                                    ← Gửi lại mã xác nhận
                                </button>
                            </div>
                        </form>
                    )}

                    <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-800 text-center">
                        <Link to="/login" className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:underline">
                            Quay lại đăng nhập
                        </Link>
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

export default ForgotPassword;
