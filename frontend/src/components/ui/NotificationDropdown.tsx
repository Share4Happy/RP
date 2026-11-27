import React, { useState, useRef, useEffect } from 'react';
import { Bell, CheckCheck, Clock, Inbox, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuthStore } from '../../store/authStore';

const formatTimeAgo = (dateString: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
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

export const NotificationDropdown: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { user } = useAuthStore();

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const { data: notifications = [] } = useQuery<any[]>({
        queryKey: ['notifications'],
        queryFn: async () => {
            const res = await api.get('analytics/notifications/');
            return res.data || [];
        },
        enabled: !!user,
        refetchInterval: 8000,
    });

    const markReadMutation = useMutation({
        mutationFn: async (data: { entity_id: string; entity_type: string }) => {
            return await api.post('analytics/notifications/read/', data);
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
        },
    });

    const markAllReadMutation = useMutation({
        mutationFn: async () => {
            return await api.post('analytics/notifications/read-all/');
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
        },
    });

    const unreadCount = notifications.filter((n) => !n.is_read).length;

    const handleItemClick = (item: any) => {
        if (!item.is_read) {
            markReadMutation.mutate({
                entity_id: item.entity_id || item.id,
                entity_type: item.entity_type,
            });
        }
        setIsOpen(false);
        if (item.entity_type === 'borrow') {
            navigate('/borrow');
        } else if (item.entity_type === 'device') {
            navigate('/maintenance');
        }
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="relative p-2 rounded-lg transition-all duration-150 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 shadow-xs active:scale-95"
                aria-label="Thông báo"
            >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-zinc-900 dark:bg-zinc-100 text-[10px] font-bold text-white dark:text-zinc-900 ring-2 ring-white dark:ring-zinc-950">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-16 sm:top-auto sm:mt-2 sm:w-96 bg-white dark:bg-[#121215] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-xl z-50 overflow-hidden animate-in fade-in duration-100 max-h-[85vh] flex flex-col">
                    {/* Header */}
                    <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/80 dark:bg-zinc-900/80 shrink-0">
                        <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">Thông Báo</span>
                            {unreadCount > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30">
                                    {unreadCount} mới
                                </span>
                            )}
                        </div>
                        {unreadCount > 0 && (
                            <button
                                onClick={() => markAllReadMutation.mutate()}
                                className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-medium transition"
                            >
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>Đọc tất cả</span>
                            </button>
                        )}
                    </div>

                    {/* List */}
                    <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800/60">
                        {notifications.length === 0 ? (
                            <div className="py-12 flex flex-col items-center justify-center text-center px-4">
                                <Inbox className="w-7 h-7 text-zinc-400 mb-2" />
                                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Không có thông báo mới</p>
                            </div>
                        ) : (
                            notifications.map((item: any, idx: number) => (
                                <div
                                    key={item.id || idx}
                                    onClick={() => handleItemClick(item)}
                                    className={`px-4 py-3 flex items-start gap-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition cursor-pointer ${
                                        !item.is_read ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                                    }`}
                                >
                                    <div className="mt-0.5 shrink-0">
                                        {item.type === 'error' || item.type === 'warning' ? (
                                            <AlertCircle className="w-4 h-4 text-rose-500" />
                                        ) : item.type === 'success' ? (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                                        ) : (
                                            <Info className="w-4 h-4 text-blue-500" />
                                        )}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                            {item.title || item.message || 'Cập nhật hệ thống'}
                                        </p>
                                        <p className="text-xs text-zinc-600 dark:text-zinc-300 line-clamp-2 mt-0.5">
                                            {item.description || item.content || item.detail}
                                        </p>
                                        <div className="flex items-center gap-2 mt-1.5">
                                            <span className="text-[10px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1 font-mono">
                                                <Clock className="w-3 h-3" />
                                                {formatTimeAgo(item.created_at || item.date)}
                                            </span>
                                        </div>
                                    </div>
                                    {!item.is_read && (
                                        <div className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-2" />
                                    )}
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

