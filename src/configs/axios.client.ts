import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "@/store/auth.store";
import { useSessionStore } from "@/store/session.store";
import { persistAuthCookies } from "@/features/auth/auth-cookies";
import { handlePlatformLockError } from "@/lib/utils/school-lock";
import { featureLockedMessage, lockedFeatureOf } from "@/features/payment/features";

const BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL!;
const BASE_PATH = process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api/v1";

type RetryConfig = InternalAxiosRequestConfig & {
  _retried?: boolean;
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
};

export const axiosClient = axios.create({
  baseURL: `${BASE_URL}${BASE_PATH}`,
  timeout: 90000,
  headers: { "Content-Type": "application/json" },
});

// Biến lưu trạng thái refresh token và hàng đợi request
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token as string);
    }
  });

  failedQueue = [];
};

const readLatestStoredTokens = () => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("auth-storage");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      state?: {
        tokens?: ReturnType<typeof useAuthStore.getState>["tokens"];
      };
    };
    return parsed?.state?.tokens ?? null;
  } catch {
    return null;
  }
};

const withCrossTabRefreshLock = async <T>(fn: () => Promise<T>): Promise<T> => {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("historytalk-refresh-token", fn);
  }
  return fn();
};

// Refresh access token dùng chung cho axios interceptor lẫn các request fetch() thô (vd: SSE stream)
// không đi qua axiosClient nên không tự động được interceptor bên dưới xử lý 401.
export const refreshAccessToken = async (): Promise<string> => {
  if (isRefreshing) {
    return new Promise<string>((resolve, reject) => {
      failedQueue.push({ resolve, reject });
    });
  }

  const initialRefreshToken = useAuthStore.getState().tokens?.refreshToken;
  if (!initialRefreshToken) {
    // Không có refresh token nghĩa là user chưa đăng nhập hoặc vừa logout —
    // đây không phải trường hợp "phiên hết hạn" nên không hiện SessionExpiredDialog.
    throw new Error("No refresh token");
  }

  isRefreshing = true;

  try {
    return await withCrossTabRefreshLock(async () => {
      // Another tab may have already rotated the refresh token while we waited for the lock.
      const latestTokens = readLatestStoredTokens();
      if (
        latestTokens?.accessToken &&
        latestTokens.refreshToken &&
        latestTokens.refreshToken !== initialRefreshToken
      ) {
        useAuthStore.getState().setTokens(latestTokens);
        const role = useAuthStore.getState().user?.role;
        if (role) {
          persistAuthCookies(
            latestTokens.accessToken,
            role,
            latestTokens.expiresIn,
            latestTokens.refreshExpiresIn,
          );
        }
        processQueue(null, latestTokens.accessToken);
        return latestTokens.accessToken;
      }

      const activeRefreshToken = latestTokens?.refreshToken ?? initialRefreshToken;

      const { data } = await axiosClient.post(
        "/auth/refresh-token",
        { refreshToken: activeRefreshToken },
        { skipAuth: true, skipAuthRefresh: true } as RetryConfig,
      );

      if (!data.success) throw new Error("Refresh failed");

      const newAccessToken = data.data.accessToken;
      const nextRefreshExpiresIn =
        data.data.refreshExpiresIn ??
        latestTokens?.refreshExpiresIn ??
        useAuthStore.getState().tokens?.refreshExpiresIn;

      useAuthStore.getState().setTokens({
        accessToken: newAccessToken,
        refreshToken: data.data.refreshToken,
        tokenType: data.data.tokenType,
        expiresIn: data.data.expiresIn,
        refreshExpiresIn: nextRefreshExpiresIn,
      });

      const role = useAuthStore.getState().user?.role;
      if (role) {
        persistAuthCookies(newAccessToken, role, data.data.expiresIn, nextRefreshExpiresIn);
      }

      processQueue(null, newAccessToken);
      return newAccessToken;
    });
  } catch (refreshError) {
    processQueue(refreshError, null);

    // Chỉ đánh dấu phiên hết hạn khi BE từ chối refresh token (400/401/403 hoặc success=false),
    // tránh đá user ra ngoài khi chỉ rớt mạng tạm thời hoặc timeout.
    const isAuthRejection =
      (axios.isAxiosError(refreshError) &&
        refreshError.response != null &&
        [400, 401, 403].includes(refreshError.response.status)) ||
      (refreshError instanceof Error && refreshError.message === "Refresh failed");

    if (isAuthRejection) {
      // Không logout/redirect ngay — chỉ báo cho người dùng biết phiên đã hết hạn,
      // việc clear auth + chuyển trang login được thực hiện khi người dùng bấm xác nhận
      // ở SessionExpiredDialog (xem src/components/session-expired-dialog.tsx).
      useSessionStore.getState().showExpired();
    }

    throw refreshError;
  } finally {
    isRefreshing = false;
  }
};

// Gắn token vào mỗi request
axiosClient.interceptors.request.use(
  (config) => {
    const authConfig = config as RetryConfig;
    const token = useAuthStore.getState().tokens?.accessToken;

    if (!authConfig.skipAuth && token) {
      config.headers["Authorization"] = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// Xử lý 401 — refresh token hoặc redirect login
axiosClient.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    // The customer's tier lacks the feature ("FEATURE_LOCKED:VOICE: ..."): every screen that shows the API message
    // then says it in plain words.
    const locked = lockedFeatureOf(error);
    if (locked && error.response?.data && typeof error.response.data === "object") {
      (error.response.data as { message?: string }).message = featureLockedMessage(locked);
    }
    if (error.response?.status === 403 && !locked) {
      const data = error.response.data as any;
      if (data && data.message === "Tài khoản của bạn đã bị vô hiệu hóa") {
        useSessionStore.getState().showLocked();
      } else {
        handlePlatformLockError(error);
      }
    }

    const original = error.config as RetryConfig | undefined;

    if (
      !original ||
      original.skipAuthRefresh ||
      error.response?.status !== 401 ||
      original._retried
    ) {
      return Promise.reject(error);
    }

    original._retried = true;

    try {
      const newAccessToken = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${newAccessToken}`;
      return axiosClient(original);
    } catch {
      return Promise.reject(error);
    }
  },
);
