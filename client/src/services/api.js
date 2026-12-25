import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export const TOKEN_KEY = 'krikbuzz_auth_token';

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getWsUrl(matchId, since = null) {
  const configured = import.meta.env.VITE_WS_URL;
  let base;
  if (configured) {
    base = configured.replace(/\/$/, '');
  } else {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    base = `${protocol}//${window.location.host}/ws`;
  }
  const params = new URLSearchParams({ matchId });
  if (since !== null && since !== undefined) {
    params.set('since', String(since));
  }
  return `${base}?${params.toString()}`;
}

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.error || err?.message || fallback;
}
