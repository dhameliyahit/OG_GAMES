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

export const deleteGame = async (id) => {
  const res = await api.delete(`/games/${id}`);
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

export default api;
