import { apiClient } from './axios.js';

export async function fetchMatches() {
  const { data } = await apiClient.get('/matches');
  return data.matches || [];
}

export async function fetchMatch(matchId) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}`);
  return data.match;
}

export async function fetchScorecard(matchId) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/scorecard`);
  return data;
}

export async function fetchBallsSince(matchId, since = 0) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/balls`, {
    params: { since },
  });
  return data.balls || [];
}

export async function submitPredictionApi(matchId, { innings, over, bucket }) {
  const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/predictions`, {
    innings,
    over,
    bucket,
  });
  return data.prediction;
}

export async function fetchMyPredictions(matchId) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/predictions/me`);
  return data.predictions || [];
}

export async function fetchLeaderboard(matchId) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/leaderboard`);
  return data.leaderboard || [];
}

export async function fetchChatHistory(matchId, limit = 50) {
  const { data } = await apiClient.get(`/matches/${encodeURIComponent(matchId)}/chat`, {
    params: { limit },
  });
  return data.messages || [];
}

export async function sendChatMessage(matchId, text) {
  const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/chat`, { text });
  return data.message;
}

export async function askMatchQuestion(matchId, question) {
  const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/ask`, {
    question,
  });
  return data.answer;
}

export async function fetchAdminStatus() {
  const { data } = await apiClient.get('/admin/status');
  return data;
}

export async function triggerAdminSimulation(matchId, outcome = '') {
  const body = outcome ? { outcome } : {};
  const { data } = await apiClient.post(`/matches/${encodeURIComponent(matchId)}/simulate`, body);
  return data;
}
