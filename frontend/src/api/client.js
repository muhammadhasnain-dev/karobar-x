/**
 * Single API client for Karobar X (Frontend Rule 1).
 * This is the ONLY file in the frontend that communicates with the backend.
 * Parses { error: { code, message, details } } and throws friendly APIErrors.
 */

const BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export class ApiClientError extends Error {
  constructor(message, { code = 'REQUEST_FAILED', status = 0, details = null } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, params } = {}) {
  let url = `${BASE_URL}${path}`;
  if (params) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        qs.set(k, String(v));
      }
    });
    const queryString = qs.toString();
    if (queryString) url += `?${queryString}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiClientError(
      'Unable to reach the Karobar X backend server. Make sure the API is running.',
      { code: 'NETWORK_ERROR', status: 0 }
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const errObj = data?.error;
    throw new ApiClientError(
      errObj?.message || `Request failed with status ${response.status}`,
      {
        code: errObj?.code || 'HTTP_ERROR',
        status: response.status,
        details: errObj?.details ?? null,
      }
    );
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),

  getDashboard: () => request('/dashboard'),

  getProducts: (params) => request('/products', { params }),
  createProduct: (payload) => request('/products', { method: 'POST', body: payload }),
  updateProduct: (id, payload) => request(`/products/${id}`, { method: 'PATCH', body: payload }),

  getCustomers: (params) => request('/customers', { params }),
  createCustomer: (payload) => request('/customers', { method: 'POST', body: payload }),
  getCustomerLedger: (customerId) => request(`/customers/${customerId}/ledger`),

  processMessage: (payload) => request('/process-message', { method: 'POST', body: payload }),

  createOrder: (payload) => request('/orders', { method: 'POST', body: payload }),
  approveOrder: (orderId, payload) =>
    request(`/orders/${orderId}/approve`, { method: 'POST', body: payload || {} }),
  getOrders: (params) => request('/orders', { params }),
  getOrder: (orderId) => request(`/orders/${orderId}`),

  recordPayment: (payload) => request('/payments', { method: 'POST', body: payload }),

  previewReminder: (customerId) =>
    request('/reminders/preview', { method: 'POST', body: { customer_id: customerId } }),

  verifyAuditChain: (simulateTamper = false) =>
    request('/audit/verify', {
      params: simulateTamper ? { simulate_tamper: 'true' } : undefined,
    }),

  transcribeVoice: async (wavBlob, language = 'ur-PK') => {
    const formData = new FormData();
    formData.append('file', wavBlob, 'voice_note.wav');
    formData.append('language', language);

    let response;
    try {
      response = await fetch(`${BASE_URL}/transcribe-voice`, {
        method: 'POST',
        body: formData,
      });
    } catch {
      throw new ApiClientError(
        'Unable to reach the Karobar X backend server for voice transcription.',
        { code: 'NETWORK_ERROR', status: 0 }
      );
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;
    if (!response.ok) {
      const errObj = data?.error;
      throw new ApiClientError(
        errObj?.message || `Voice transcription failed (${response.status})`,
        {
          code: errObj?.code || 'TRANSCRIBE_FAILED',
          status: response.status,
          details: errObj?.details ?? null,
        }
      );
    }
    return data;
  },
};
