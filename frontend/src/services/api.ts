import axios from 'axios';
import { useAuthStore } from '../store/authStore';

// Axios instance cho backend local MongoDB (thiết bị, mượn/trả, bảo trì)
const api = axios.create({
    baseURL: '/api/v1',
    headers: {
        'Content-Type': 'application/json',
    },
});

// Request interceptor: tự động gắn access token và xử lý trailing slash
api.interceptors.request.use(
    (config) => {
        const token = useAuthStore.getState().token;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        // Tự động thêm trailing slash nếu thiếu (trừ trường hợp là file có định dạng .xxx)
        if (config.url && !config.url.endsWith('/') && !config.url.includes('?') && !config.url.includes('#')) {
            const parts = config.url.split('/');
            const lastPart = parts[parts.length - 1];
            if (lastPart && !lastPart.includes('.')) {
                config.url += '/';
            }
        }

        return config;
    },
    (error) => Promise.reject(error)
);

// Response interceptor: xử lý 401 (token hết hạn)
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        if (error.response?.status === 401 && !originalRequest._retry) {
            originalRequest._retry = true;
            try {
                const { refreshToken, login } = useAuthStore.getState();
                if (refreshToken) {
                    // Thử refresh token
                    const res = await authAxios.post('auth/refresh', { refreshToken });
                    const newAccessToken = res.data?.accessToken || res.data?.access_token;
                    const newRefreshToken = res.data?.refreshToken || res.data?.refresh_token;
                    if (newAccessToken) {
                        login(newAccessToken, newRefreshToken || refreshToken);
                        originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
                        return api(originalRequest);
                    }
                }
            } catch {
                // Refresh thất bại → logout
            }
            useAuthStore.getState().logout();
        }
        return Promise.reject(error);
    }
);

// Axios instance riêng cho API S4H Auth — đi qua Vite proxy /s4h-auth để tránh CORS
export const authAxios = axios.create({
    baseURL: '/s4h-auth',
    headers: {
        'Content-Type': 'application/json',
    },
});

// Gắn token cho authAxios khi gọi các endpoint cần auth (users/me, v.v.)
authAxios.interceptors.request.use(
    (config) => {
        const token = useAuthStore.getState().token;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        // KHÔNG thêm trailing slash cho authAxios (S4H API nhạy cảm với slash)
        return config;
    },
    (error) => Promise.reject(error)
);

export default api;
