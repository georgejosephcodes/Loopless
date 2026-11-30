import { useMemo } from 'react';
import axios from 'axios';
import { useAuth } from '@clerk/react';

const baseURL = import.meta.env.VITE_API_URL || '';

const api = axios.create({ baseURL });

export const errorMessage = (err, fallback = 'Something went wrong.') =>
  err?.response?.data?.error || fallback;

/**
 * Hook that returns a stable Axios instance with the Clerk session token
 * automatically attached as Authorization: Bearer <token>.
 *
 * Usage inside any React component or hook:
 *   const api = useApi();
 *   const { data } = await api.get('/api/trips');
 */
export function useApi() {
  const { getToken } = useAuth();

  return useMemo(() => {
    const authApi = axios.create({ baseURL });

    authApi.interceptors.request.use(async (config) => {
      const token = await getToken();
      if (token) config.headers.Authorization = `Bearer ${token}`;
      return config;
    });

    return authApi;
  }, [getToken]);
}

// Unauthenticated instance for public endpoints (e.g. /api/shared/:token)
export default api;
