export const API_BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const detail = typeof data === 'object' && data?.detail ? data.detail : `Request failed (${res.status})`;
    throw new Error(detail);
  }
  return data;
}

export const nexraApi = {
  health: () => request('/api/health'),
  getDashboard: () => request('/api/dashboard'),

  streamNext: (mode = 'mixed', count = 1) =>
    request('/api/stream/next', {
      method: 'POST',
      body: JSON.stringify({ mode, count }),
    }),

  getSamples: (label = 'all', limit = 30) =>
    request(`/api/samples?label=${encodeURIComponent(label)}&limit=${limit}`),

  predictSingle: (features, source = 'Single Scan', actual_label = null) =>
    request('/api/predict', {
      method: 'POST',
      body: JSON.stringify({ features, source, actual_label }),
    }),

  predictBatchCsv: (csv_text, max_rows = 100) =>
    request('/api/predict/batch', {
      method: 'POST',
      body: JSON.stringify({ csv_text, max_rows }),
    }),

  getTransactions: (status = '', limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (status) params.set('status', status);
    return request(`/api/transactions?${params.toString()}`);
  },

  clearTransactions: () => request('/api/transactions', { method: 'DELETE' }),

  getAlerts: (analystStatus = '') => {
    const q = analystStatus ? `?analyst_status=${encodeURIComponent(analystStatus)}` : '';
    return request(`/api/alerts${q}`);
  },

  resolveAlert: (transactionId, analyst_status, analyst_notes = '') =>
    request(`/api/alerts/${encodeURIComponent(transactionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ analyst_status, analyst_notes }),
    }),

  getModels: () => request('/api/models'),
  getReportSummary: () => request('/api/reports/summary'),
  getCsvExportUrl: () => `${API_BASE}/api/reports/export.csv`,

  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};