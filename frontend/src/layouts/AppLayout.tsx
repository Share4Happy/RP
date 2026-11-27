import React, { useState, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import {
    LayoutDashboard,
    Laptop,
    CalendarCheck,
    RotateCcw,
    Wrench,
    Users as UsersIcon,
    MessageSquare,
    HelpCircle,
    MessageCircle,
    Settings,
    LogOut,
    User as UserIcon,
    ChevronRight,
    ChevronDown,
    Menu,
    PanelLeftClose,
    PanelLeft,
    X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/auth.service';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { NotificationDropdown } from '../components/ui/NotificationDropdown';
import { ProfileModal } from '../components/ui/ProfileModal';

interface NavItem {
    path: string;
    label: string;
    icon: React.ReactNode;
}

export const AppLayout: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user: currentUser, logout, token } = useAuthStore();

    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [profileModalOpen, setProfileModalOpen] = useState(false);
    const [userDropdownOpen, setUserDropdownOpen] = useState(false);
    const userMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
                setUserDropdownOpen(false);
            }
        };
        const handleOpenProfile = () => setProfileModalOpen(true);
        window.addEventListener('open-profile-modal', handleOpenProfile);
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            window.removeEventListener('open-profile-modal', handleOpenProfile);
        };
    }, []);

    // Close mobile menu on route change
    useEffect(() => {
        setMobileOpen(false);
    }, [location.pathname]);

    // Prevent body scrolling when mobile drawer is open
    useEffect(() => {
        if (mobileOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = '';
        }
        return () => {
            document.body.style.overflow = '';
        };
    }, [mobileOpen]);

    const handleLogout = () => {
        if (token) {
            authService.logout(token);
        }
        logout();
        navigate('/login');
    };

    const navItems: NavItem[] = [
        ...(currentUser?.role === 'Admin'
            ? [{ path: '/dashboard', label: 'Bảng Điều Khiển', icon: <LayoutDashboard className="w-5 h-5" /> }]
            : []),
        { path: '/devices', label: 'Danh Mục Thiết Bị', icon: <Laptop className="w-5 h-5" /> },
        { path: '/borrow', label: 'Mượn & Đặt Chỗ', icon: <CalendarCheck className="w-5 h-5" /> },
        { path: '/return', label: 'Trả Thiết Bị', icon: <RotateCcw className="w-5 h-5" /> },
        { path: '/maintenance', label: 'Bảo Trì & Sự Cố', icon: <Wrench className="w-5 h-5" /> },
        ...(currentUser?.role === 'Admin'
            ? [
                { path: '/users', label: 'Quản Lý Người Dùng', icon: <UsersIcon className="w-5 h-5" /> },
                { path: '/zalo-groups', label: 'Nhóm Thông Báo Zalo', icon: <MessageCircle className="w-5 h-5" /> },
            ]
            : []),
        ...(['Admin', 'Management'].includes(currentUser?.role || '')
            ? [{ path: '/feedback', label: 'Góp Ý & Phản Hồi', icon: <MessageSquare className="w-5 h-5" /> }]
            : []),
        { path: '/guide', label: 'Hướng Dẫn Sử Dụng', icon: <HelpCircle className="w-5 h-5" /> },
        { path: '/settings', label: 'Cài Đặt Hệ Thống', icon: <Settings className="w-5 h-5" /> },
    ];

    const breadcrumbNameMap: Record<string, string> = {
        '/dashboard': 'Bảng Điều Khiển',
        '/devices': 'Danh Mục Thiết Bị',
        '/borrow': 'Mượn & Đặt Chỗ',
        '/return': 'Trả Thiết Bị',
        '/maintenance': 'Bảo Trì Thiết Bị',
        '/users': 'Người Dùng',
        '/zalo-groups': 'Nhóm Zalo',
        '/feedback': 'Góp Ý',
        '/guide': 'Hướng Dẫn',
        '/settings': 'Cài Đặt',
    };

    const currentTitle = breadcrumbNameMap[location.pathname] || 'Trang';

    // Renders the Sidebar content (handles both Desktop & Mobile independently)
    const renderSidebarContent = (isMobile: boolean = false) => {
        const isCollapsed = isMobile ? false : collapsed;

        return (
            <div className="flex flex-col h-full bg-white dark:bg-[#0c0c0e] border-r border-zinc-200 dark:border-zinc-800 transition-all duration-200 select-none">
                {/* Brand Logo Header */}
                <div className="h-16 px-4 md:px-5 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80">
                    <Link
                        to="/"
                        onClick={() => isMobile && setMobileOpen(false)}
                        className="flex items-center gap-3 overflow-hidden"
                    >
                        <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-sm shrink-0 tracking-tighter shadow-md shadow-blue-600/20">
                            RP
                        </div>
                        {!isCollapsed && (
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="font-bold text-base tracking-tight text-zinc-900 dark:text-zinc-100">
                                    DMS
                                </span>
                                <span className="text-xs px-1.5 py-0.5 rounded-md font-mono font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                    v3.0
                                </span>
                            </div>
                        )}
                    </Link>

                    {/* Desktop Collapse Button */}
                    {!isMobile && !isCollapsed && (
                        <button
                            onClick={() => setCollapsed(true)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition"
                            title="Thu gọn menu"
                        >
                            <PanelLeftClose className="w-5 h-5" />
                        </button>
                    )}

                    {/* Mobile Close Button */}
                    {isMobile && (
                        <button
                            onClick={() => setMobileOpen(false)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition"
                            aria-label="Đóng menu"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    )}
                </div>

                {/* Nav Menu Items */}
                <div className="flex-1 py-4 px-3 overflow-y-auto space-y-1.5">
                    {navItems.map((item) => {
                        const isActive = location.pathname === item.path;
                        return (
                            <Link
                                key={item.path}
                                to={item.path}
                                onClick={() => isMobile && setMobileOpen(false)}
                                className={`flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${isActive
                                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-600/15 dark:text-blue-400 font-semibold shadow-xs border-l-3 border-blue-600 dark:border-blue-500'
                                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/60'
                                    }`}
                                title={isCollapsed ? item.label : undefined}
                            >
                                <span className="shrink-0">{item.icon}</span>
                                {!isCollapsed && <span className="truncate">{item.label}</span>}
                            </Link>
                        );
                    })}
                </div>

                {/* Bottom User Profile Section */}
                <div className="p-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
                    {!isMobile && isCollapsed ? (
                        <button
                            onClick={() => setCollapsed(false)}
                            className="w-full flex justify-center p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                            title="Mở rộng menu"
                        >
                            <PanelLeft className="w-5 h-5" />
                        </button>
                    ) : (
                        <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/60 dark:border-zinc-800/60 flex items-center justify-between gap-3">
                            <div
                                onClick={() => {
                                    if (isMobile) setMobileOpen(false);
                                    setProfileModalOpen(true);
                                }}
                                className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer hover:opacity-80 transition"
                            >
                                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white font-bold flex items-center justify-center text-sm shrink-0 shadow-sm">
                                    {currentUser?.full_name?.charAt(0) || currentUser?.email?.charAt(0) || 'U'}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                        {currentUser?.full_name || 'Người Dùng'}
                                    </p>
                                    <p className="text-xs text-zinc-400 truncate">
                                        {currentUser?.role || 'User'}
                                    </p>
                                </div>
                            </div>

                            {/* Mobile Logout quick button */}
                            {isMobile && (
                                <button
                                    onClick={handleLogout}
                                    className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                                    title="Đăng xuất"
                                >
                                    <LogOut className="w-4 h-4" />
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="min-h-screen bg-[#fafafa] dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex flex-col md:flex-row antialiased">
            {/* Desktop Sidebar (Spacious & Modern) */}
            <aside
                className={`hidden md:block shrink-0 sticky top-0 h-screen z-30 transition-all duration-200 ${collapsed ? 'w-20' : 'w-68'
                    }`}
            >
                {renderSidebarContent(false)}
            </aside>

            {/* Mobile Drawer (Identical Full View to Desktop) */}
            {mobileOpen && (
                <div className="fixed inset-0 z-50 md:hidden flex animate-in fade-in duration-150">
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
                        onClick={() => setMobileOpen(false)}
                    />
                    {/* Drawer Panel */}
                    <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10 animate-in slide-in-from-left duration-200">
                        {renderSidebarContent(true)}
                    </div>
                </div>
            )}

            {/* Main Content Layout */}
            <div className="flex-1 flex flex-col min-w-0">
                {/* Header Topbar */}
                <header className="sticky top-0 z-20 h-16 px-4 md:px-6 lg:px-8 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-[#09090b]/90 backdrop-blur-md flex items-center justify-between gap-4">
                    {/* Left: Mobile Toggle & Breadcrumbs */}
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setMobileOpen(true)}
                            className="md:hidden p-2 rounded-xl text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                            aria-label="Mở menu"
                        >
                            <Menu className="w-6 h-6" />
                        </button>

                        <div className="flex items-center gap-2 text-xs sm:text-sm">
                            <span className="text-zinc-400 font-medium hidden sm:inline">DMS</span>
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 hidden sm:inline" />
                            <span className="font-bold text-zinc-900 dark:text-zinc-100 text-sm">{currentTitle}</span>
                        </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2.5">
                        <ThemeToggle />
                        <NotificationDropdown />

                        {/* User Menu Dropdown */}
                        <div className="relative" ref={userMenuRef}>
                            <button
                                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                                className="flex items-center gap-2.5 p-1.5 pr-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                            >
                                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center text-xs shadow-xs">
                                    {currentUser?.full_name?.charAt(0) || currentUser?.email?.charAt(0) || 'U'}
                                </div>
                                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 hidden sm:inline truncate max-w-[130px]">
                                    {currentUser?.full_name || currentUser?.email || 'Tài khoản'}
                                </span>
                                <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
                            </button>

                            {userDropdownOpen && (
                                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl z-50 py-1.5 overflow-hidden animate-in fade-in duration-100">
                                    <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
                                        <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                            {currentUser?.full_name || 'Người dùng'}
                                        </p>
                                        <p className="text-[11px] text-zinc-400 truncate font-mono mt-0.5">
                                            {currentUser?.email}
                                        </p>
                                    </div>

                                    <button
                                        onClick={() => {
                                            setUserDropdownOpen(false);
                                            setProfileModalOpen(true);
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 flex items-center gap-2.5 transition font-medium"
                                    >
                                        <UserIcon className="w-4 h-4 text-zinc-400" />
                                        <span>Hồ sơ cá nhân</span>
                                    </button>

                                    <button
                                        onClick={() => {
                                            setUserDropdownOpen(false);
                                            navigate('/settings');
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 flex items-center gap-2.5 transition font-medium"
                                    >
                                        <Settings className="w-4 h-4 text-zinc-400" />
                                        <span>Cài đặt</span>
                                    </button>

                                    <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

                                    <button
                                        onClick={() => {
                                            setUserDropdownOpen(false);
                                            handleLogout();
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 transition font-semibold"
                                    >
                                        <LogOut className="w-4 h-4 text-rose-500" />
                                        <span>Đăng xuất</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Main Content Area - Full Width */}
                <main className="flex-1 p-4 md:p-6 lg:p-8 w-full">
                    <Outlet />
                </main>
            </div>

            {/* Profile Modal */}
            <ProfileModal isOpen={profileModalOpen} onClose={() => setProfileModalOpen(false)} />
        </div>
    );
};

export default AppLayout;
