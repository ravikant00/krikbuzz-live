import { apiClient } from './axios.js';

export async function signupApi({ name, email, password }) {
  const { data } = await apiClient.post('/auth/signup', { name, email, password });
  return data;
}

export async function loginApi({ email, password }) {
  const { data } = await apiClient.post('/auth/login', {
    email: email.trim().toLowerCase(),
    password,
  });
  return data;
}

export async function getMeApi() {
  const { data } = await apiClient.get('/auth/me');
  return data;
}
