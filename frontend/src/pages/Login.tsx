import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, Lock, ArrowRight, Eye, EyeOff, Loader2, HelpCircle } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/auth.service';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export const Login: React.FC = () => {
    const navigate = useNavigate();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { login, setUser } = useAuthStore();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            // Tự động kết nối: Ưu tiên S4H Hub, tự động chuyển tiếp cục bộ ngầm nếu cổng trường gián đoạn
            const data = await authService.login(email.trim(), password);
            login(data.access_token, data.refresh_token, data.provider);

            // Fetch user profile immediately
            const user = await authService.getCurrentUser();
            setUser(user);

            navigate('/');
        } catch (err: any) {
            const msg = err.message || err.response?.data?.message || err.response?.data?.detail;
            setError(msg || 'Email hoặc mật khẩu không đúng. Vui lòng thử lại.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#fafafa] dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex flex-col justify-between p-4 sm:p-6 antialiased">
            {/* Topbar */}
            <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
                <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center text-white dark:text-zinc-900 font-black text-xs tracking-tighter">
                        RP
                    </div>
                    <span className="font-bold text-sm tracking-tight">DMS Pro</span>
                </div>
                <ThemeToggle />
            </div>

            {/* Main Center Card */}
            <div className="w-full max-w-md mx-auto my-auto py-8">
                <div className="bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-xl">
                    <div className="mb-6 text-center">
                        <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-white">
                            Đăng nhập hệ thống
                        </h1>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                            Quản lý thiết bị cơ sở vật chất và mượn trả
                        </p>
                    </div>

                    {error && (
                        <div className="mb-4 p-3 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-600 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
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
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                    Mật khẩu
                                </label>
                                <Link
                                    to="/forgot-password"
                                    className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition"
                                >
                                    Quên mật khẩu?
                                </Link>
                            </div>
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

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full mt-2 py-2.5 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:bg-zinc-800 dark:hover:bg-white active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs"
                        >
                            {loading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <>
                                    <span>Đăng Nhập</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                </>
                            )}
                        </button>
                    </form>

                    <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-zinc-800 text-center space-y-3">
                        <p className="text-xs text-zinc-500">
                            Chưa có tài khoản?{' '}
                            <Link to="/register" className="font-semibold text-zinc-900 dark:text-zinc-100 hover:underline">
                                Đăng ký ngay
                            </Link>
                        </p>

                        <div className="flex items-center justify-center text-[11px] text-zinc-400">
                            <button
                                type="button"
                                onClick={() => window.open('https://drive.google.com/file/d/1in6pCLa36PBZ4Q0bcmkg-jQggm2kiCbt/preview', '_blank')}
                                className="hover:text-zinc-600 dark:hover:text-zinc-300 inline-flex items-center gap-1 transition"
                            >
                                <HelpCircle className="w-3 h-3" />
                                <span>Hướng dẫn sử dụng</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Footer */}
            <div className="text-center text-[11px] text-zinc-400">
                © {new Date().getFullYear()} Device Management System. All rights reserved.
            </div>
        </div>
    );
};

export default Login;
