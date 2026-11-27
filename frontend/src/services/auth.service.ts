import { authAxios } from './api';

// ─── Types ───────────────────────────────────────────────────
export type S4HRole = 'ROLE_ADMIN' | 'ROLE_MKT' | 'ROLE_STUDENT' | 'ROLE_USER';

export interface S4HUserModel {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    roles: S4HRole[];
    avatarUrl?: string;
    bio?: string;
    gender?: 'MALE' | 'FEMALE' | 'OTHER';
    birthday?: string;
}

// Internal user model dùng trong RP
export interface User {
    _id: string;
    email: string;
    full_name: string;
    role: string;
    is_active: boolean;
    identity_id?: string;
    phone_number?: string;
    avatarUrl?: string;
    avatar_url?: string;
    student_class?: string;
    major?: string;
    faculty?: string;
    user_type?: string;
    is_priority?: boolean;
    can_borrow?: boolean;
}

export interface LoginResponse {
    access_token: string;
    refresh_token: string;
    provider?: 's4h' | 'local';
    fallbackTriggered?: boolean;
}

// ─── Role Mapping ─────────────────────────────────────────────
export function mapRole(roles: S4HRole[]): string {
    if (roles.includes('ROLE_ADMIN')) return 'Admin';
    if (roles.includes('ROLE_MKT')) return 'Management';
    return 'User';
}

export function mapS4HUser(s4h: S4HUserModel): User {
    return {
        _id: s4h.id,
        email: s4h.email,
        full_name: [s4h.lastName, s4h.firstName].filter(Boolean).join(' '),
        role: mapRole(s4h.roles),
        is_active: true,
        phone_number: s4h.phone,
        avatarUrl: s4h.avatarUrl,
    };
}

// ─── Auth Service ─────────────────────────────────────────────
// Tất cả request đi qua Vite proxy /s4h-auth → https://api-auth.s4h.edu.vn
export const authService = {
    login: async (
        email: string,
        password: string,
        mode: 'auto' | 's4h' | 'local' = 'auto'
    ): Promise<LoginResponse> => {
        const { default: api } = await import('./api');

        // Chế độ dự phòng cục bộ trực tiếp (RP DMS Internal)
        if (mode === 'local') {
            const res = await api.post('/auth/login-json/', { email, password });
            return {
                access_token: res.data.access_token,
                refresh_token: res.data.refresh_token || res.data.access_token,
                provider: 'local',
            };
        }

        // Chế độ S4H trực tiếp
        if (mode === 's4h') {
            const response = await authAxios.post('auth/login', { email, password });
            const data = response.data;
            return {
                access_token: data?.accessToken || data?.access_token || data?.token || '',
                refresh_token: data?.refreshToken || data?.refresh_token || '',
                provider: 's4h',
            };
        }

        // Chế độ Auto-Failover thông minh:
        // 1. Thử gửi tới S4H với giới hạn timeout 4 giây
        try {
            const response = await authAxios.post('auth/login', { email, password }, { timeout: 4000 });
            const data = response.data;
            return {
                access_token: data?.accessToken || data?.access_token || data?.token || '',
                refresh_token: data?.refreshToken || data?.refresh_token || '',
                provider: 's4h',
            };
        } catch (s4hErr: any) {
            const isServerDown = !s4hErr.response || s4hErr.response.status >= 500 || s4hErr.code === 'ECONNABORTED';

            // 2. Tự động kích hoạt Local Fallback Auth
            try {
                const localRes = await api.post('/auth/login-json/', { email, password });
                return {
                    access_token: localRes.data.access_token,
                    refresh_token: localRes.data.refresh_token || localRes.data.access_token,
                    provider: 'local',
                    fallbackTriggered: true,
                };
            } catch (localErr: any) {
                if (isServerDown) {
                    const fallbackDetail = localErr.response?.data?.detail;
                    throw new Error(fallbackDetail || 'Cổng xác thực trường (S4H) đang gián đoạn. Tài khoản chưa có mật khẩu dự phòng nội bộ.');
                }
                throw s4hErr;
            }
        }
    },

    register: async (
        userData: {
            email: string;
            password: string;
            firstName: string;
            lastName: string;
            phone: string;
            identity_id?: string;
            student_class?: string;
            major?: string;
            faculty?: string;
            user_type?: string;
        },
        mode: 'auto' | 's4h' | 'local' = 'auto'
    ) => {
        const { default: api } = await import('./api');

        if (mode === 'local') {
            const fullName = [userData.lastName, userData.firstName].filter(Boolean).join(' ') || userData.email;
            const res = await api.post('/users/', {
                email: userData.email,
                password: userData.password,
                full_name: fullName,
                phone_number: userData.phone,
                identity_id: userData.identity_id || undefined,
                student_class: userData.student_class || undefined,
                major: userData.major || undefined,
                faculty: userData.faculty || undefined,
                user_type: userData.user_type || 'Sinh viên',
            });
            return res.data;
        }

        try {
            const response = await authAxios.post('auth/register', {
                email: userData.email,
                password: userData.password,
                firstName: userData.firstName,
                lastName: userData.lastName,
                phone: userData.phone,
                sendCredentialsToEmail: false,
            }, { timeout: 5000 });

            // Sync extra fields to local Mongo profile if S4H succeeds
            try {
                const fullName = [userData.lastName, userData.firstName].filter(Boolean).join(' ') || userData.email;
                await api.post('/users/', {
                    email: userData.email,
                    password: userData.password,
                    full_name: fullName,
                    phone_number: userData.phone,
                    identity_id: userData.identity_id || undefined,
                    student_class: userData.student_class || undefined,
                    major: userData.major || undefined,
                    faculty: userData.faculty || undefined,
                    user_type: userData.user_type || 'Sinh viên',
                });
            } catch {
                // Ignore if local sync user already exists or fails quietly
            }

            return response.data;
        } catch (s4hErr: any) {
            const isServerDown = !s4hErr.response || s4hErr.response.status >= 500 || s4hErr.code === 'ECONNABORTED';
            if (mode === 'auto' && isServerDown) {
                console.warn('[Register] S4H Auth down, falling back to local registration...');
                const fullName = [userData.lastName, userData.firstName].filter(Boolean).join(' ') || userData.email;
                const res = await api.post('/users/', {
                    email: userData.email,
                    password: userData.password,
                    full_name: fullName,
                    phone_number: userData.phone,
                    identity_id: userData.identity_id || undefined,
                    student_class: userData.student_class || undefined,
                    major: userData.major || undefined,
                    faculty: userData.faculty || undefined,
                    user_type: userData.user_type || 'Sinh viên',
                });
                return { ...res.data, fallbackTriggered: true };
            }
            throw s4hErr;
        }
    },

    checkHealth: async (): Promise<{ s4h_online: boolean; local_auth_ready: boolean }> => {
        const { default: api } = await import('./api');
        try {
            const res = await api.get('/auth/health/');
            return res.data;
        } catch {
            return { s4h_online: false, local_auth_ready: true };
        }
    },

    getCurrentUser: async (): Promise<User> => {
        // Fetch from local RP Backend to get all custom fields (phone_number, identity_id)
        // Note: The api instance will automatically resolve the Token and fetch from /api/v1/users/me/
        const { default: api } = await import('./api');
        const response = await api.get<any>('users/me/');
        const userData = response.data;
        return { ...userData, _id: userData.id || userData._id } as User;
    },

    logout: async (accessToken: string): Promise<void> => {
        try {
            await authAxios.post('auth/logout', { accessToken });
        } catch {
            // Bỏ qua lỗi khi logout, vẫn xoá local state
        }
    },

    refreshToken: async (refreshToken: string): Promise<LoginResponse> => {
        const response = await authAxios.post('auth/refresh', { refreshToken });
        const data = response.data;
        return {
            access_token: data?.accessToken || data?.access_token || '',
            refresh_token: data?.refreshToken || data?.refresh_token || refreshToken,
        };
    },

    forgotPassword: async (email: string): Promise<void> => {
        await authAxios.post('auth/resetPassword', { email });
    },

    resetPassword: async (data: { email: string; code: string; newPassword: string }): Promise<void> => {
        await authAxios.post('auth/resetPassword/confirm', {
            email: data.email,
            code: data.code,
            newPassword: data.newPassword,
        });
    },

    updateProfile: async (userId: string, data: {
        firstName: string;
        lastName: string;
        gender?: 'MALE' | 'FEMALE' | 'OTHER';
        bio?: string;
    }): Promise<User> => {
        const response = await authAxios.put<S4HUserModel>(`users/${userId}`, data);
        return mapS4HUser(response.data);
    },

    changePassword: async (data: { oldPassword: string; newPassword: string }): Promise<void> => {
        await authAxios.post('users/changePassword', {
            oldPassword: data.oldPassword,
            newPassword: data.newPassword,
        });
    },
};
