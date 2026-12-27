import axios from 'axios';
import { API_URL, AUTH_TOKEN_KEY } from '../utils/constants.js';

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(callback) {
  onUnauthorizedCallback = callback;
}

export const apiClient = axios.create({
  baseURL: API_URL,
  timeout: 30_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    let message = 'Something went wrong. Please try again.';
    if (error.code === 'ECONNABORTED') {
      message = 'Request timed out. Please check your connection.';
    } else if (!error.response) {
      message = 'Unable to reach the server. Please check if the backend is running.';
    } else if (data?.error) {
      message = data.error;
    } else if (data?.reason) {
      message = data.reason;
    }

    if (status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }

    const normalized = new Error(message);
    normalized.status = status || 0;
    normalized.data = data || null;
    normalized.isNetworkError = !error.response;
    return Promise.reject(normalized);
  }
);
