import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Laptop,
    ShoppingCart,
    Calendar,
    History,
    AlertCircle,
    Users,
    Download,
    Trophy,
    Clock,
    UserCheck,
    Wrench,
    CalendarDays,
    ChevronRight,
    Sparkles
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip as RechartsTooltip,
    Legend,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell
} from 'recharts';
import api from '../services/api';
import dayjs from 'dayjs';
import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';

const formatTimeAgo = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString.endsWith('Z') ? dateString : `${dateString}Z`);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (seconds < 60) return `${Math.max(1, seconds)}s trước`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}p trước`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h trước`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d trước`;
    return `${Math.floor(days / 30)}th trước`;
};

const getImageUrl = (url?: string, type: 'thumb' | 'medium' | 'full' = 'full'): string => {
    if (!url) return '';
    let cleanUrl = url.trim();
    const STATIC_BASE = '/api/v1';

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

// Vibrant avatar colors for top users
const AVATAR_COLORS = [
    'bg-blue-600 text-white',
    'bg-emerald-600 text-white',
    'bg-indigo-600 text-white',
    'bg-amber-600 text-white',
    'bg-rose-600 text-white',
];

export const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const { user: currentUser } = useAuthStore();
    const { isDark } = useThemeStore();

    const [selectedMonth, setSelectedMonth] = useState<string>(dayjs().format('YYYY-MM'));
    const [exportLoading, setExportLoading] = useState(false);
    const [exportNotice, setExportNotice] = useState<string | null>(null);

    const { data: stats, isLoading } = useQuery({
        queryKey: ['dashboard-stats'],
        queryFn: async () => {
            const response = await api.get('/analytics/dashboard/');
            return response.data;
        },
    });

    const handleExport = async () => {
        setExportLoading(true);
        setExportNotice(null);
        try {
            const [year, month] = selectedMonth.split('-');
            const response = await api.get(`/analytics/export/borrows?month=${parseInt(month)}&year=${year}`, {
                responseType: 'blob',
            });

            const blob = new Blob([response.data], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `bao_cao_muon_T${month}_${year}.xlsx`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);

            setExportNotice('Xuất báo cáo thành công!');
            setTimeout(() => setExportNotice(null), 3000);
        } catch (error) {
            console.error('Export error:', error);
            setExportNotice('Lỗi khi xuất file báo cáo!');
            setTimeout(() => setExportNotice(null), 3000);
        } finally {
            setExportLoading(false);
        }
    };

    // Semantic status colors for donut chart
    const deviceStatusData = [
        { name: 'Sẵn Sàng', value: stats?.available || 0, color: '#10b981' }, // Emerald
        { name: 'Đang Mượn', value: stats?.borrowed || 0, color: '#3b82f6' }, // Blue
        { name: 'Bảo Trì / Hỏng', value: (stats?.maintenance || 0) + (stats?.broken || 0), color: '#f43f5e' }, // Rose
    ];

    if (isLoading) {
        return (
            <div className="py-20 flex flex-col items-center justify-center gap-2">
                <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-zinc-500 font-mono">Đang tải số liệu hệ thống...</p>
            </div>
        );
    }

    const statCards = [
        {
            title: 'Tổng Thiết Bị',
            value: stats?.total_devices || 0,
            unit: 'máy',
            icon: <Laptop className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
            iconBg: 'bg-blue-500/10 border-blue-500/25',
            borderColor: 'hover:border-blue-500/60',
            onClick: () => navigate('/devices'),
        },
        {
            title: 'Đang Mượn',
            value: stats?.active_borrows || 0,
            unit: 'thiết bị',
            icon: <ShoppingCart className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
            iconBg: 'bg-indigo-500/10 border-indigo-500/25',
            borderColor: 'hover:border-indigo-500/60',
            onClick: () => navigate('/borrow'),
        },
        {
            title: 'Lượt Mượn Tháng',
            value: stats?.monthly_borrows || 0,
            unit: 'lượt',
            icon: <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
            iconBg: 'bg-sky-500/10 border-sky-500/25',
            borderColor: 'hover:border-sky-500/60',
            onClick: () => navigate('/borrow'),
        },
        {
            title: 'Tổng Lượt Mượn',
            value: stats?.total_borrows || 0,
            unit: 'lần',
            icon: <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
            iconBg: 'bg-emerald-500/10 border-emerald-500/25',
            borderColor: 'hover:border-emerald-500/60',
            onClick: () => navigate('/borrow'),
        },
        {
            title: 'Sự Cố Đang Mở',
            value: stats?.open_tickets || 0,
            unit: 'ticket',
            icon: <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
            iconBg: 'bg-rose-500/10 border-rose-500/25',
            borderColor: 'hover:border-rose-500/60',
            onClick: () => navigate('/maintenance'),
        },
        {
            title: 'Người Dùng Tích Cực',
            value: stats?.total_active_users || 0,
            unit: 'người',
            icon: <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
            iconBg: 'bg-amber-500/10 border-amber-500/25',
            borderColor: 'hover:border-amber-500/60',
            onClick: () => navigate('/users'),
        },
    ];

    return (
        <div className="space-y-6 w-full">
            {/* Header Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 dark:text-white flex items-center gap-2">
                        <span>Tổng Quan Hệ Thống</span>
                        <Sparkles className="w-5 h-5 text-amber-500" />
                    </h1>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-1">
                        Xin chào <span className="font-bold text-zinc-900 dark:text-white">{currentUser?.full_name || 'Quản trị viên'}</span>. Đây là báo cáo hiện trạng kho thiết bị.
                    </p>
                </div>

                <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <button
                        onClick={() => navigate('/devices')}
                        className="w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition shadow-sm text-center"
                    >
                        Mượn Thiết Bị
                    </button>
                    <button
                        onClick={() => navigate('/borrow')}
                        className="w-full sm:w-auto px-3.5 py-2 rounded-lg text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-white dark:bg-[#121215] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 active:scale-95 transition flex items-center justify-center gap-1.5 shadow-2xs"
                    >
                        <span>Duyệt Yêu Cầu</span>
                        <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                    </button>
                </div>
            </div>

            {/* Stat Cards Grid - High Contrast */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-3.5">
                {statCards.map((card, idx) => (
                    <div
                        key={idx}
                        onClick={card.onClick}
                        className={`p-3.5 sm:p-4 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 ${card.borderColor} transition-all duration-200 cursor-pointer flex flex-col justify-between shadow-xs hover:shadow-sm group`}
                    >
                        <div className="flex items-center justify-between mb-2 sm:mb-3">
                            <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 truncate">
                                {card.title}
                            </span>
                            <div className={`p-1.5 rounded-lg border ${card.iconBg} shrink-0 transition-transform group-hover:scale-110`}>
                                {card.icon}
                            </div>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                            <span className="text-xl sm:text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
                                {card.value}
                            </span>
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">{card.unit}</span>
                        </div>
                    </div>
                ))}
            </div>

            {/* Charts Section - Full Width */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Monthly Borrow Trend (8 cols) */}
                <div className="lg:col-span-8 p-4 sm:p-6 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800">
                        <div>
                            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-blue-500" />
                                <span>Xu Hướng Mượn Thiết Bị (6 Tháng Qua)</span>
                            </h2>
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                                Số lượng thiết bị thực tế xuất kho theo từng tháng
                            </p>
                        </div>

                        {/* Export Controls */}
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                            <input
                                type="month"
                                value={selectedMonth}
                                onChange={(e) => setSelectedMonth(e.target.value)}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-blue-500 transition"
                            />
                            <button
                                onClick={handleExport}
                                disabled={exportLoading}
                                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 flex items-center gap-1.5 transition disabled:opacity-50 shadow-xs"
                            >
                                <Download className="w-3.5 h-3.5" />
                                <span>{exportLoading ? 'Đang xuất...' : 'Xuất Excel'}</span>
                            </button>
                        </div>
                    </div>

                    {exportNotice && (
                        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                            {exportNotice}
                        </div>
                    )}

                    <div className="h-64 sm:h-72 w-full pt-2">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={stats?.monthly_stats || []} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#27272a' : '#f4f4f5'} vertical={false} />
                                <XAxis dataKey="name" stroke={isDark ? '#d4d4d8' : '#71717a'} fontSize={11} tickLine={false} />
                                <YAxis stroke={isDark ? '#d4d4d8' : '#71717a'} fontSize={11} tickLine={false} />
                                <RechartsTooltip
                                    contentStyle={{
                                        backgroundColor: isDark ? '#18181b' : '#ffffff',
                                        borderColor: isDark ? '#3f3f46' : '#e4e4e7',
                                        borderRadius: '8px',
                                        fontSize: '11px',
                                    }}
                                />
                                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                                <Bar dataKey="borrows" name="Số thiết bị mượn" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={20} />
                                <Bar dataKey="sessions" name="Số lượt mượn (phiên)" fill="#6366f1" radius={[4, 4, 0, 0]} barSize={20} />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Device Status Donut (4 cols) */}
                <div className="lg:col-span-4 p-4 sm:p-6 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 flex flex-col justify-between shadow-xs">
                    <div>
                        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            <span>Tỷ Lệ Trạng Thái Thiết Bị</span>
                        </h2>
                        <p className="text-[11px] text-zinc-600 dark:text-zinc-300 mt-0.5">
                            Phân bổ thiết bị trong kho
                        </p>
                    </div>

                    <div className="h-52 sm:h-56 w-full relative flex items-center justify-center my-2">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={deviceStatusData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={78}
                                    paddingAngle={4}
                                    dataKey="value"
                                >
                                    {deviceStatusData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    contentStyle={{
                                        backgroundColor: isDark ? '#18181b' : '#ffffff',
                                        borderColor: isDark ? '#3f3f46' : '#e4e4e7',
                                        borderRadius: '8px',
                                        fontSize: '11px',
                                    }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-2xl font-black text-zinc-900 dark:text-white">
                                {stats?.total_devices || 0}
                            </span>
                            <span className="text-[10px] uppercase font-mono text-zinc-500 dark:text-zinc-400 font-semibold">Tổng máy</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                        {deviceStatusData.map((item, idx) => (
                            <div key={idx} className="text-center p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/60 dark:border-zinc-800">
                                <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 mb-1">
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                                    <span className="truncate">{item.name}</span>
                                </div>
                                <p className="text-sm font-black text-zinc-900 dark:text-white">{item.value}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Bottom 4 Cards Grid - High Contrast */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
                {/* 1. Thiết Bị Phổ Biến Nhất */}
                <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 flex flex-col shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800 mb-2">
                        <div className="flex items-center gap-2">
                            <Trophy className="w-4 h-4 text-amber-500" />
                            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                                Thiết Bị Phổ Biến
                            </h2>
                        </div>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">Lượt mượn</span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-72 overflow-y-auto">
                        {(stats?.popular_devices || []).length === 0 ? (
                            <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Chưa có dữ liệu</p>
                        ) : (
                            (stats?.popular_devices || []).map((item: any, idx: number) => {
                                const rankBadge =
                                    idx === 0
                                        ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                                        : idx === 1
                                        ? 'bg-slate-400/15 text-slate-400 dark:text-slate-300 border-slate-400/30'
                                        : idx === 2
                                        ? 'bg-orange-500/15 text-orange-500 border-orange-500/30'
                                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700';

                                return (
                                    <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="w-9 h-9 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shrink-0 flex items-center justify-center">
                                                {item.image ? (
                                                    <img src={getImageUrl(item.image, 'thumb')} alt={item.name} className="w-full h-full object-cover" />
                                                ) : (
                                                    <Laptop className="w-4 h-4 text-zinc-400" />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">{item.name}</p>
                                                <p className="text-[11px] text-zinc-600 dark:text-zinc-300 font-medium">{item.count} lượt mượn</p>
                                            </div>
                                        </div>
                                        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${rankBadge}`}>
                                            #{idx + 1}
                                        </span>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* 2. Người Dùng Tích Cực */}
                <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 flex flex-col shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800 mb-2">
                        <div className="flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-blue-500" />
                            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                                Người Dùng Tích Cực
                            </h2>
                        </div>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">Nhiều nhất</span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-72 overflow-y-auto">
                        {(stats?.top_users || []).length === 0 ? (
                            <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Chưa có dữ liệu</p>
                        ) : (
                            (stats?.top_users || []).map((item: any, idx: number) => {
                                const avatarColor = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                                const rankBadge =
                                    idx === 0
                                        ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                                        : idx === 1
                                        ? 'bg-slate-400/15 text-slate-400 dark:text-slate-300 border-slate-400/30'
                                        : idx === 2
                                        ? 'bg-orange-500/15 text-orange-500 border-orange-500/30'
                                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700';

                                return (
                                    <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`w-8 h-8 rounded-lg ${avatarColor} font-bold flex items-center justify-center text-xs shrink-0 shadow-2xs`}>
                                                {item.name?.charAt(0) || 'U'}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">{item.name}</p>
                                                <p className="text-[11px] text-zinc-600 dark:text-zinc-300 font-medium">{item.count} lượt mượn</p>
                                            </div>
                                        </div>
                                        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${rankBadge}`}>
                                            Top {idx + 1}
                                        </span>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* 3. Sắp Đến Hạn Trả (3 ngày tới) */}
                <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 flex flex-col shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800 mb-2">
                        <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-rose-500" />
                            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                                Sắp Đến Hạn Trả
                            </h2>
                        </div>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">3 ngày</span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-72 overflow-y-auto">
                        {(!stats?.upcoming_returns || stats.upcoming_returns.length === 0) ? (
                            <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400 flex flex-col items-center justify-center gap-1">
                                <CalendarDays className="w-5 h-5 text-zinc-400 mb-1" />
                                <span>Không có thiết bị sắp đến hạn</span>
                            </div>
                        ) : (
                            stats.upcoming_returns.map((item: any, idx: number) => (
                                <div key={idx} className="py-2.5 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                            {item.device} {item.quantity > 1 && <span className="font-mono text-zinc-600 dark:text-zinc-400">(x{item.quantity})</span>}
                                        </p>
                                        <p className="text-[11px] text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5 mt-0.5 font-medium">
                                            <span>{item.user}</span>
                                            <span>•</span>
                                            <span>Hạn: {dayjs(item.return_date).format('DD/MM/YYYY')}</span>
                                        </p>
                                    </div>
                                    <span
                                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${item.is_overdue
                                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30 font-bold'
                                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                            }`}
                                    >
                                        {item.is_overdue ? 'Quá hạn' : 'Sắp hạn'}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>

                {/* 4. Hoạt Động Gần Đây */}
                <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121215] border border-zinc-200/90 dark:border-zinc-800 flex flex-col shadow-xs">
                    <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800 mb-2">
                        <div className="flex items-center gap-2">
                            <History className="w-4 h-4 text-indigo-500" />
                            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white">
                                Hoạt Động Gần Đây
                            </h2>
                        </div>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 font-medium">Trực tiếp</span>
                    </div>

                    <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 max-h-72 overflow-y-auto">
                        {(stats?.recent_activity || []).length === 0 ? (
                            <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">Chưa có hoạt động</p>
                        ) : (
                            (stats?.recent_activity || []).map((item: any, idx: number) => (
                                <div key={idx} className="py-2.5 flex items-start gap-2.5">
                                    <div className="mt-0.5 p-1.5 rounded-lg shrink-0 border bg-blue-500/10 text-blue-500 border-blue-500/20">
                                        {item.type === 'maintenance' ? (
                                            <Wrench className="w-3.5 h-3.5 text-rose-500" />
                                        ) : (
                                            <ShoppingCart className="w-3.5 h-3.5 text-blue-500" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                                {item.user}
                                            </p>
                                            <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">
                                                {formatTimeAgo(item.date)}
                                            </span>
                                        </div>
                                        <p className="text-xs text-zinc-600 dark:text-zinc-300 truncate mt-0.5 font-medium">
                                            {item.device} {item.quantity > 1 && `(x${item.quantity})`}
                                        </p>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;
