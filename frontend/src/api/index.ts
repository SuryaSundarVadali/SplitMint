import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

const api = axios.create({
  baseURL: API_URL,
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auth
export const auth = {
  register: (data: { email: string; password: string; name: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
};

// Groups
export const groups = {
  getAll: () => api.get('/groups'),
  getById: (id: number) => api.get(`/groups/${id}`),
  create: (data: { name: string }) => api.post('/groups', data),
  update: (id: number, data: { name: string }) => api.put(`/groups/${id}`, data),
  delete: (id: number) => api.delete(`/groups/${id}`),
};

// Expenses
export const expenses = {
  getByGroup: (groupId: number) => api.get(`/expenses/group/${groupId}`),
  search: (groupId: number, params: any) => api.get(`/expenses/group/${groupId}/search`, { params }),
  create: (data: any) => api.post('/expenses', data),
  update: (id: number, data: any) => api.put(`/expenses/${id}`, data),
  delete: (id: number) => api.delete(`/expenses/${id}`),
};

// Balances
export const balances = {
  getByGroup: (groupId: number) => api.get(`/balances/group/${groupId}`),
  getMemberBalance: (groupId: number, memberId: number) =>
    api.get(`/balances/group/${groupId}/member/${memberId}`),
};

// MintSense AI
export const mintsense = {
  parse: (data: { text: string; group_id: number }) => api.post('/mintsense/parse', data),
  getSummary: (groupId: number) => api.get(`/mintsense/summary/${groupId}`),
};

// Members
export const members = {
  getByGroup: (groupId: number) => api.get(`/members/group/${groupId}`),
  add: (data: { group_id: number; name: string }) => api.post('/members', data),
  remove: (id: number) => api.delete(`/members/${id}`),
};

export default api;
