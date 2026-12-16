import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../config/api.config';

const apiClient = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
        'bypass-tunnel-reminder': 'true', // Required for localtunnel to skip interstitial page
    },
    timeout: 30000, // 30s — localtunnel warmup can be slow on first request
});


// Set auth token for authenticated requests
export const setAuthToken = (token) => {
    if (token) {
        apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
        delete apiClient.defaults.headers.common['Authorization'];
    }
};

// ── SecureStore shim (mirrors authStore.js) ────────────────────────────────
// expo-secure-store requires a native build. In Expo Go the native module is
// not bridged, so we check availability first and fall back to AsyncStorage.
const getTokenSafe = async (key) => {
    try {
        const SecureStore = await import('expo-secure-store');
        const available = await SecureStore.isAvailableAsync();
        if (available) {
            const val = await SecureStore.getItemAsync(key);
            if (val !== null) return val;
        }
        return await AsyncStorage.getItem(key);
    } catch {
        return await AsyncStorage.getItem(key);
    }
};

const deleteTokenSafe = async (key) => {
    try {
        const SecureStore = await import('expo-secure-store');
        const available = await SecureStore.isAvailableAsync();
        if (available) {
            await SecureStore.deleteItemAsync(key);
        }
        await AsyncStorage.removeItem(key);
    } catch {
        await AsyncStorage.removeItem(key);
    }
};

// ── Request interceptor: self-healing auth token ────────────────────────────
// Reads the token from Zustand on every outgoing request as a fallback.
// This fixes the race condition where home screens call APIs before
// setAuthToken() has been invoked (e.g. during initial rehydration).
apiClient.interceptors.request.use((config) => {
    if (!config.headers['Authorization']) {
        try {
            // Lazy require avoids a circular import at module load time
            const useAuthStore = require('../store/authStore').default;
            const token = useAuthStore.getState().accessToken;
            if (token) {
                config.headers['Authorization'] = `Bearer ${token}`;
            }
        } catch (_) {
            // Store not yet initialised — no-op, the request proceeds without token
        }
    }
    return config;
});

// ── Single unified response interceptor ────────────────────────────────────
//   1. Auto-retry once on tunnel transient errors (408, 503)
//   2. Auto-refresh access token on 401 and retry the original request
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
apiClient.interceptors.response.use(
    (response) => {
        try {
            const useConfigStore = require('../store/configStore').default;
            if (useConfigStore.getState().maintenanceMode) {
                useConfigStore.getState().setMaintenanceMode(false);
            }
        } catch (_) {}
        return response;
    },
    async (error) => {
        const status = error.response?.status;
        const originalRequest = error.config;

        // If backend reports admin-enabled Maintenance Mode, do NOT retry as a transient tunnel glitch
        if (status === 503 && error.response?.data?.maintenanceMode) {
            try {
                const useConfigStore = require('../store/configStore').default;
                useConfigStore.getState().setMaintenanceMode(true, error.response.data.error);
            } catch (_) {}
            return Promise.reject(error);
        }

        const isTransientNetworkError = 
            status === 408 || 
            status === 502 || 
            status === 503 || 
            status === 504 || 
            error.code === 'ECONNABORTED' || 
            error.message?.includes('Network Error');

        // ── Render cold-start & transient network retry ─────────────────────
        if (isTransientNetworkError && originalRequest && !originalRequest._tunnelRetried) {
            originalRequest._tunnelRetried = true;
            console.warn(`⚠️ Network/Server cold start (${status || error.code || 'timeout'}), retrying in 2s...`);
            await sleep(2000);
            return apiClient(originalRequest);
        }

        // ── Token refresh on 401 ──────────────────────────────────────────
        // ── Token refresh on 401 ──────────────────────────────────────────
        // Keys must match what authStore.js writes: separate keys per token.
        const isAuthEndpointToSkip = originalRequest.url?.includes('/auth/refresh') || 
                                     originalRequest.url?.includes('/auth/send-otp') || 
                                     originalRequest.url?.includes('/auth/verify-otp');
        if (status === 401 &&
            !originalRequest._retry &&
            !isAuthEndpointToSkip
        ) {
            originalRequest._retry = true;
            try {
                const refreshToken = await getTokenSafe('edhigo_refresh_token');

                if (refreshToken) {
                    // Use apiClient (not raw axios) so default headers like
                    // bypass-tunnel-reminder are included. Mark with _retry so
                    // the interceptor doesn't try to refresh the refresh call.
                    const resp = await apiClient.post('/auth/refresh', {
                        refreshToken,
                    });

                    const { accessToken, refreshToken: newRefreshToken } = resp.data;
                    setAuthToken(accessToken);
                    originalRequest.headers['Authorization'] = `Bearer ${accessToken}`;

                    // Persist both tokens — the server rotates the refresh token
                    // on every use, so we must save the new one or the next
                    // refresh will send the already-revoked old token → 401.
                    try {
                        const SecureStore = await import('expo-secure-store');
                        const available = await SecureStore.isAvailableAsync();
                        if (available) {
                            await SecureStore.setItemAsync('edhigo_access_token', accessToken);
                            if (newRefreshToken) {
                                await SecureStore.setItemAsync('edhigo_refresh_token', newRefreshToken);
                            }
                        } else {
                            await AsyncStorage.setItem('edhigo_access_token', accessToken);
                            if (newRefreshToken) {
                                await AsyncStorage.setItem('edhigo_refresh_token', newRefreshToken);
                            }
                        }
                    } catch {
                        await AsyncStorage.setItem('edhigo_access_token', accessToken);
                        if (newRefreshToken) {
                            await AsyncStorage.setItem('edhigo_refresh_token', newRefreshToken);
                        }
                    }

                    return apiClient(originalRequest);
                }
            } catch (refreshError) {
                console.error('Token refresh failed — user must re-login:', refreshError);
                // Clear stored tokens and update Zustand state to trigger redirect to login
                try {
                    const useAuthStore = (await import('../store/authStore')).default;
                    useAuthStore.getState().logout();
                } catch (logoutError) {
                    console.error('Failed to trigger logout in authStore:', logoutError);
                    await deleteTokenSafe('edhigo_access_token');
                    await deleteTokenSafe('edhigo_refresh_token');
                }
            }
        }

        return Promise.reject(error);
    }
);

// ─── Auth API ───
export const authAPI = {
    sendOTP: async (phone, type = 'login') => {
        try {
            return await apiClient.post('/auth/send-otp', { phone, type, purpose: type });
        } catch (err) {
            if (err?.response?.status === 404 && err?.response?.data?.isExistingUser === undefined) {
                return await apiClient.post('/send_otp.php', { phone, type, purpose: type });
            }
            throw err;
        }
    },
    verifyOTP: async (phone, otp, registrationData = {}) => {
        try {
            return await apiClient.post('/auth/verify-otp', { phone, otp, ...registrationData });
        } catch (err) {
            if (err?.response?.status === 404 && !err?.response?.data?.error) {
                return await apiClient.post('/verify_otp.php', { phone, otp, ...registrationData });
            }
            throw err;
        }
    },
    resendOTP: async (phone, type = 'login') => {
        try {
            return await apiClient.post('/auth/send-otp', { phone, type });
        } catch (err) {
            if (err?.response?.status === 404 && err?.response?.data?.isExistingUser === undefined) {
                return await apiClient.post('/resend_otp.php', { phone, type });
            }
            throw err;
        }
    },
    logout: async () => {
        try {
            return await apiClient.post('/auth/logout');
        } catch (err) {
            if (err?.response?.status === 404) {
                return await apiClient.post('/logout.php');
            }
            return { data: { success: true } };
        }
    },
    demoLogin: (role) => apiClient.post('/auth/demo-login', { role }),
    setRole: (role) => apiClient.post('/auth/set-role', { role }),
    updateProfile: (data) => apiClient.put('/auth/profile', data),
    getMe: () => apiClient.get('/auth/me'),
    refreshToken: (refreshToken) => apiClient.post('/auth/refresh', { refreshToken }),
};

// ─── Job API ───
export const jobAPI = {
    createJob: (jobData) => apiClient.post('/jobs', jobData),
    getJobs: (filters) => apiClient.get('/jobs', { params: filters }),
    getMyJobs: () => apiClient.get('/jobs/my-jobs'),
    getWorkerHistory: () => apiClient.get('/jobs/worker-history'),
    getWorkerJobs: () => apiClient.get('/jobs/my-work'),    // ← all jobs via JobApplication
    getJob: (jobId) => apiClient.get(`/jobs/${jobId}`),
    updateStatus: (jobId, status) => apiClient.put(`/jobs/${jobId}/status`, { status }),
    acceptJob: (jobId, workerId) => apiClient.post(`/jobs/${jobId}/accept`, { workerId }),
    withdrawJob: (jobId) => apiClient.post(`/jobs/${jobId}/withdraw`),  // Radio System
    cancelJob: (jobId) => apiClient.delete(`/jobs/${jobId}`),
    getNearbyWorkers: (params = {}) => apiClient.get('/jobs/nearby-workers', { params }),
    getWageRates: () => apiClient.get('/jobs/wage-rates'),
};


// ─── Attendance API ───
export const attendanceAPI = {
    checkIn: (data) => apiClient.post('/attendance/check-in', data),
    checkOut: (data) => apiClient.post('/attendance/check-out', data),
    getRecords: (jobId) => apiClient.get(`/attendance/${jobId}`),
};

// ─── Payment API ───
export const paymentAPI = {
    makePayment: (data) => apiClient.post('/payments', data),
    getHistory: (userId) => apiClient.get(`/payments/history/${userId}`),
    getDetails: (paymentId) => apiClient.get(`/payments/${paymentId}`),
    confirmPayment: (jobId, upiRef) => apiClient.patch(`/payments/${jobId}/confirm`, { upiRef }),
    createRazorpayOrder: (data) => apiClient.post('/payments/razorpay/order', data),
    verifyRazorpayPayment: (data) => apiClient.post('/payments/razorpay/verify', data),
};

// ─── Dinasari Pay API (Custom In-App Checkout) ───
export const payAPI = {
    getBanks: () => apiClient.get('/pay/banks'),
    createOrder: (data) => apiClient.post('/pay/orders', data),
    initiateOrder: (orderId, data) => apiClient.post(`/pay/orders/${orderId}/initiate`, data),
    verifyOrder: (orderId, data) => apiClient.post(`/pay/orders/${orderId}/verify`, data),
    getOrderStatus: (orderId) => apiClient.get(`/pay/orders/${orderId}/status`),
};


// ─── Rating API ───
export const ratingAPI = {
    submitRating: (data) => apiClient.post('/ratings', data),
    rateWorker: (data) => apiClient.post('/ratings/worker', data),
    rateFarmer: (data) => apiClient.post('/ratings/farmer', data),
    getRatings: (userId) => apiClient.get(`/ratings/user/${userId}`),
};

// ─── Group API ───
export const groupAPI = {
    createGroup: (data) => apiClient.post('/groups', data),
    getMyGroups: (config = {}) => apiClient.get('/groups/my-groups', config),
    getGroupDetails: (groupId) => apiClient.get(`/groups/${groupId}`),
    getGroupJobs: (groupId) => apiClient.get(`/groups/${groupId}/jobs`),
    acceptGroupJob: (data) => apiClient.post('/groups/accept-job', data),
    addMember: (groupId, data) => apiClient.post(`/groups/${groupId}/members`, data),
    addMemberByPhone: (groupId, data) => apiClient.post(`/groups/${groupId}/members/by-phone`, data),
    removeMember: (groupId, workerId) => apiClient.delete(`/groups/${groupId}/members/${workerId}`),
    updateMember: (groupId, workerId, data) => apiClient.patch(`/groups/${groupId}/members/${workerId}`, data),
    updateGroupStatus: (groupId, status) => apiClient.patch(`/groups/${groupId}/status`, { status }),
    getNearbyWorkers: () => apiClient.get('/workers/nearby'),
    getGroupMessages: (groupId) => apiClient.get(`/chats/${groupId}/messages`),
    respondToInvite: (groupId, inviteId, action) => apiClient.post(`/groups/${groupId}/respond-invite`, { inviteId, action }),
    deleteGroup: (groupId) => apiClient.delete(`/groups/${groupId}`),
    exitGroup: (groupId) => apiClient.post(`/groups/${groupId}/exit`),
    getPendingInvites: () => apiClient.get('/groups/pending-invites'),
};

// ─── Worker API (F1) ───
export const workerAPI = {
    getEarnings: () => apiClient.get('/workers/earnings'),
    getNearby:   (params = {}) => apiClient.get('/workers/nearby', { params }),
};

// ─── Upload API (M4) ───
export const uploadAPI = {
    uploadProfilePicture: (formData) => apiClient.post('/upload/profile-picture', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    }),
};

// ─── Dispute API (F2) ───
export const disputeAPI = {
    fileDispute: (data) => apiClient.post('/disputes', data),
    getMyDisputes: () => apiClient.get('/disputes/my'),
    getJobDisputes: (jobId) => apiClient.get(`/disputes/job/${jobId}`),
};

// ─── Notification API (F7) ───
export const notificationAPI = {
    getNotifications: (params) => apiClient.get('/notifications', { params }),
    markAsRead: (id) => apiClient.patch(`/notifications/${id}/read`),
    markAllAsRead: () => apiClient.post('/notifications/read-all'),
    clearNotifications: () => apiClient.delete('/notifications'),
    subscribe: (email) => apiClient.post('/notifications/subscribe', { email }),
};

// ─── AI Chat & Runtime Config API ───
export const chatAPI = {
    askAI: (message) => apiClient.post('/chats/ai', { message }),
};

export const configAPI = {
    getConfig: () => apiClient.get('/config'),
};

// ─── Machinery API (F8) ───
export const machineryAPI = {
    register: (data) => apiClient.post('/machinery', data),
    getListings: (params) => apiClient.get('/machinery/listings', { params }),
    bookMachinery: (data) => apiClient.post('/machinery/book', data),
    getBookings: () => apiClient.get('/machinery/bookings'),
    getOwnerListings: () => apiClient.get('/machinery/owner/listings'),
    getOwnerBookings: () => apiClient.get('/machinery/owner/bookings'),
    updateBookingStatus: (bookingId, status) => apiClient.patch(`/machinery/bookings/${bookingId}/status`, { status }),
};

export default apiClient;
