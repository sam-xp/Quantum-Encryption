// services/api.js
// API service for backend communication with CSRF protection

import axios from 'axios';

const API_BASE_URL = 'http://localhost:5000/api';

/**
 * Get CSRF token from cookie
 * @returns {string|null} CSRF token or null if not found
 */
function getCsrfToken() {
  const cookies = document.cookie.split(';');
  for (const cookie of cookies) {
    const [name, value] = cookie.trim().split('=');
    if (name === 'csrf_token') {
      return decodeURIComponent(value);
    }
  }
  return null;
}

// Create axios instance with default config
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // Enable cookies for CSRF
});

// Add token and CSRF to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    console.log('API Request:', config.method.toUpperCase(), config.url);
    console.log('Token exists:', !!token);
    
    // Add JWT Bearer token
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      console.log('Authorization header set');
    } else {
      console.log('No token found in localStorage');
    }
    
    // Add CSRF token for state-changing requests
    const csrfToken = getCsrfToken();
    if (csrfToken && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(config.method.toUpperCase())) {
      config.headers['X-CSRF-Token'] = csrfToken;
      console.log('CSRF token added to request');
    }
    
    return config;
  },
  (error) => Promise.reject(error)
);

// Handle token expiration
api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.log('API Error:', error.response?.status, error.config?.url);
    console.log('Error data:', error.response?.data);
    
    // DON'T redirect automatically - let components handle 401 errors
    // This prevents the page reload issue
    const isAuthEndpoint = error.config?.url?.includes('/auth/login') || 
                           error.config?.url?.includes('/auth/register');
    
    // Only clear storage on 401, don't redirect
    if (error.response?.status === 401 && !isAuthEndpoint) {
      console.log('401 error detected, clearing local storage');
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      // Let the component handle the redirect through React Router
    }
    return Promise.reject(error);
  }
);

// Auth APIs
export const authAPI = {
  register: (userData) => api.post('/auth/register', userData),
  login: (credentials) => api.post('/auth/login', credentials),
  getCurrentUser: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
};

// Quantum Key APIs
export const keysAPI = {
  generateRSA: (keySize = 2048) => api.post('/keys/generate-rsa', { keySize }),
  generateQKD: (keyLength = 256) => api.post('/keys/generate-qkd', { keyLength }),
  generateEntanglement: (keySize = 256) => api.post('/keys/generate-entanglement', { keySize }),
  generatePQC: () => api.post('/keys/generate-pqc', {}),
  getMyKeys: () => api.get('/keys/my-keys'),
  downloadKey: (keyId) => api.get(`/keys/${keyId}/download`, { responseType: 'blob' }),
  deleteKey: (keyId) => api.delete(`/keys/${keyId}`),
};

// File APIs
export const filesAPI = {
  uploadFile: (formData) => api.post('/files/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  getMyFiles: () => api.get('/files/my-files'),
  getSharedFiles: () => api.get('/files/shared-files'),
  getSentFiles: () => api.get('/files/sent-files'),
  downloadFile: (fileId) => api.get(`/files/download/${fileId}`, { responseType: 'blob' }),
  downloadEncrypted: (fileId) => api.get(`/files/download-encrypted/${fileId}`, { responseType: 'blob' }),
  shareFile: (fileId, recipientUsername, quantumOptions = {}) => api.post('/files/share', {
    file_id: fileId,
    recipient_username: recipientUsername,
    quantum_options: quantumOptions
  }),
  revokeShare: (shareId, scope = 'everyone') => api.delete(`/files/share/${shareId}`, { params: { scope } }),
  deleteFile: (fileId) => api.delete(`/files/delete/${fileId}`),
  
  // Manual Decryption - decrypt files using raw keys
  manualDecrypt: (encryptedFile, keyFile, keyText, options = {}) => {
    const formData = new FormData();
    formData.append('encrypted_file', encryptedFile);
    if (keyFile) {
      formData.append('key_file', keyFile);
    }
    if (keyText) {
      formData.append('key_text', keyText);
    }
    if (options.originalFilename) {
      formData.append('original_filename', options.originalFilename);
    }
    if (options.encryptionHint) {
      formData.append('encryption_hint', options.encryptionHint);
    }
    return api.post('/files/manual-decrypt', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      responseType: 'blob'
    });
  },
  getManualDecryptInfo: () => api.get('/files/manual-decrypt/info'),
};

export const quantumAPI = {
  getTelemetry: (params = {}) => api.get('/quantum/qkd/telemetry', { params }),
  requestEntropy: (length = 32, note) => api.post('/quantum/entropy', { length, note }),
  getEntanglementStatus: (shareId) => api.get(`/quantum/entanglement/${shareId}`),
  confirmEntanglement: (shareId, measurement) => api.post(`/quantum/entanglement/${shareId}/confirm`, { measurement }),
  getIntegrity: (params = {}) => api.get('/quantum/integrity', { params }),
  
  // Advanced Quantum Features
  runCHSHTest: (trials = 500) => api.post('/quantum/chsh-test', { trials }),
  generateFullQKD: (options = {}) => api.post('/quantum/qkd/generate-full', {
    key_length: options.keyLength || 256,
    use_decoy: options.useDecoy !== false,
    error_correction: options.errorCorrection !== false,
    privacy_amplification: options.privacyAmplification !== false,
    channel_noise: options.channelNoise || 0.0
  }),
  analyzeSecurityParameters: (params = {}) => api.post('/quantum/security-analysis', {
    key_length: params.keyLength || 256,
    qber: params.qber || 0.05,
    leaked_bits: params.leakedBits || 0,
    final_key_length: params.finalKeyLength || params.keyLength || 256
  }),
  getQuantumRandomBytes: (length = 32, backend = 'qiskit') => api.post('/quantum/entropy/qrng', { 
    length, 
    backend 
  }),
  
  // Eve Simulation APIs
  simulateEve: (options = {}) => api.post('/quantum/eve/simulate', {
    key_length: options.keyLength || 256,
    interception_rate: options.interceptionRate || 0.5,
    channel_noise: options.channelNoise || 0.0
  }),
  getEveHistory: (limit = 20) => api.get('/quantum/eve/history', { params: { limit } }),
  
  // Enhanced Step-by-Step Simulation API
  simulateDetailed: (options = {}) => api.post('/quantum/eve/simulate-detailed', {
    num_qubits: options.numQubits || 20,
    interception_rate: options.interceptionRate || 0.5,
    eve_enabled: options.eveEnabled !== false,
    channel_noise: options.channelNoise || 0.0
  }),
  
  // Message Encryption/Decryption with Quantum Key
  encryptMessage: (message, keyB64) => api.post('/quantum/eve/encrypt-message', {
    message,
    key_b64: keyB64
  }),
  decryptMessage: (encryptedB64, keyB64) => api.post('/quantum/eve/decrypt-message', {
    encrypted_b64: encryptedB64,
    key_b64: keyB64
  }),
  
  // Eve Demo (Multi-Device) APIs
  startEveDemo: (role = 'alice', interceptionRate = 0) => api.post('/quantum/eve/demo/start', { 
    role, 
    interception_rate: interceptionRate 
  }),
  joinEveDemo: (sessionCode, role) => api.post('/quantum/eve/demo/join', { 
    session_code: sessionCode, 
    role 
  }),
  runEveDemo: (sessionId, options = {}) => api.post(`/quantum/eve/demo/${sessionId}/run`, {
    interception_rate: options.interceptionRate,
    key_length: options.keyLength || 256,
    channel_noise: options.channelNoise || 0.0,
    use_decoy_states: options.use_decoy_states,
    privacy_amplification: options.privacy_amplification
  }),
  testSocketEmit: (sessionId) => api.post(`/quantum/eve/demo/${sessionId}/test-emit`),
  leaveEveDemo: (sessionId) => api.post(`/quantum/eve/demo/${sessionId}/leave`),
  endEveDemo: (sessionId) => api.post(`/quantum/eve/demo/${sessionId}/end`),
  getEveDemoStatus: (sessionId) => api.get(`/quantum/eve/demo/${sessionId}/status`),
  postEveDemoAction: (sessionId, body) => api.post(`/quantum/eve/demo/${sessionId}/action`, body),
  
  // Timeline Step-by-Step Demo APIs
  getEveDemoTimeline: (sessionId) => api.get(`/quantum/eve/demo/${sessionId}/timeline`),
  eveDemoStep: (sessionId, action, position = null) => api.post(`/quantum/eve/demo/${sessionId}/step`, {
    action,
    position
  }),
  eveDemoControl: (sessionId, action, intervalMs = null) => api.post(`/quantum/eve/demo/${sessionId}/control`, {
    action,
    interval_ms: intervalMs
  }),
};

export default api;
