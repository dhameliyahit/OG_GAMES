import axios from 'axios';

const isDev = typeof window !== 'undefined' && window.location.port === '5173';
const BACKEND_ORIGIN = isDev ? 'http://localhost:7000' : '';
const API_BASE = `${BACKEND_ORIGIN}/api`;

export const getBackendUrl = (path = '') => {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BACKEND_ORIGIN}${clean}`;
};

const api = axios.create({
  baseURL: API_BASE,
});

export const ADMIN_TOKEN_KEY = 'oggames_admin_token';

api.interceptors.request.use((config) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem(ADMIN_TOKEN_KEY) : null;
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== 'undefined') {
      const reqUrl = error.config?.url || '';
      if (!reqUrl.includes('/auth/login')) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        localStorage.removeItem('oggames_admin_user');
        localStorage.removeItem('admin_user');
        window.dispatchEvent(new CustomEvent('oggames-admin-unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const loginAdmin = async (email, password) => {
  const res = await api.post('/auth/login', { email, password });
  return res.data;
};

export const verifyAdminToken = async () => {
  const res = await api.get('/auth/verify');
  return res.data;
};

export const changeAdminPassword = async (data) => {
  const res = await api.post('/auth/change-password', data);
  return res.data;
};

export const getCategories = async () => {
  const res = await api.get('/categories');
  return res.data.categories || [];
};

export const createCategory = async (data) => {
  const res = await api.post('/categories', data);
  return res.data;
};

export const deleteCategory = async (id) => {
  const res = await api.delete(`/categories/${id}`);
  return res.data;
};

export const getGames = async (status = 'all') => {
  const res = await api.get(`/games?status=${status}`);
  return res.data.games || [];
};

export const uploadGame = async (formData) => {
  const res = await api.post('/games/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
};

export const updateGame = async (id, formData) => {
  const res = await api.put(`/games/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
};

export const updateGameStatus = async (id, status) => {
  const res = await api.patch(`/games/${id}/status`, { status });
  return res.data;
};

export const healGame = async (id) => {
  const res = await api.post(`/games/${id}/heal`);
  return res.data;
};

export const verifyGame = async (id) => {
  const res = await api.post(`/games/${id}/verify`);
  return res.data;
};

export const previewAutoFetch = async (data) => {
  const res = await api.post('/autofetch/preview', data);
  return res.data;
};

export const syncOnlineGamesCategories = async () => {
  const res = await api.post('/autofetch/sync-onlinegames-categories');
  return res.data;
};

export const importAutoFetchGame = async (data) => {
  const res = await api.post('/autofetch/import', data);
  return res.data;
};

export const extractUrlMetadata = async (url) => {
  const res = await api.post('/autofetch/extract-url', { url });
  return res.data;
};

export const suggestCategories = async (data) => {
  const res = await api.post('/categories/suggest', data);
  return res.data;
};

export const suggestSeoContent = async (data) => {
  const res = await api.post('/games/seo-suggest', data);
  return res.data;
};

export const upgradeGameSeo = async (id) => {
  const res = await api.post(`/games/${id}/seo-upgrade`);
  return res.data;
};

export const upgradeAllGamesSeo = async (overwrite = false) => {
  const res = await api.post('/games/seo-upgrade-all', { overwrite });
  return res.data;
};

export const bulkGamesAction = async (ids, action, extra = {}) => {
  const res = await api.post('/games/bulk', { ids, action, ...extra });
  return res.data;
};

export const deleteGame = async (id) => {
  const res = await api.delete(`/games/${id}`);
  return res.data;
};

export const getIssues = async ({ gameId = '', status = 'all' } = {}) => {
  const params = new URLSearchParams();
  if (gameId) params.set('game_id', String(gameId));
  if (status && status !== 'all') params.set('status', status);
  const res = await api.get(`/issues?${params.toString()}`);
  return res.data;
};

export const updateIssue = async (id, data) => {
  const res = await api.patch(`/issues/${id}`, data);
  return res.data;
};

export const deleteIssue = async (id) => {
  const res = await api.delete(`/issues/${id}`);
  return res.data;
};

export const scanAllGamesHealth = async () => {
  const res = await api.post('/issues/scan-all');
  return res.data;
};

export const runAdsenseCleanup = async (options = { rewriteThinOnly: true, pauseTrademarkRisk: true }) => {
  const res = await api.post('/games/adsense-cleanup', options);
  return res.data;
};

export const getSiteSettings = async () => {
  const res = await api.get('/settings');
  return res.data;
};

export const updateSiteSettings = async (settings) => {
  const res = await api.put('/settings', settings);
  return res.data;
};

export const getContactMessages = async () => {
  const res = await api.get('/contact');
  return res.data;
};

export const updateContactStatus = async (id, status) => {
  const res = await api.patch(`/contact/${id}`, { status });
  return res.data;
};

export const deleteContactMessage = async (id) => {
  const res = await api.delete(`/contact/${id}`);
  return res.data;
};

export default api;
