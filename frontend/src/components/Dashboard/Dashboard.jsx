// components/Dashboard/Dashboard.jsx
// Main dashboard component

import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { keysAPI, filesAPI, quantumAPI } from '../../services/api';

function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [loadingFlags, setLoadingFlags] = useState({ rsa: false, qkd: false, ent: false, pqc: false });
  const [notification, setNotification] = useState(null);
  const [stats, setStats] = useState({ keys: 0, files: 0, shares: 0 });
  const [integritySummary, setIntegritySummary] = useState(null);

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    try {
      // Fetch all stats in parallel
      const [keysRes, filesRes, sharedRes, sentRes, integrityRes] = await Promise.all([
        keysAPI.getMyKeys(),
        filesAPI.getMyFiles(),
        filesAPI.getSharedFiles(),
        filesAPI.getSentFiles(),
        quantumAPI.getIntegrity({ limit: 10 })
      ]);
      
      setStats({ 
        keys: keysRes.data.count || 0,
        files: filesRes.data.files?.length || 0,
        shares: (sharedRes.data.files?.length || 0) + (sentRes.data.files?.length || 0)
      });

      setIntegritySummary(integrityRes.data?.summary || null);
    } catch (error) {
      console.error('Failed to fetch stats:', error);
      // Set defaults if fetch fails
      setStats({ keys: 0, files: 0, shares: 0 });
      setIntegritySummary(null);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const showNotification = (message, type = 'success') => {
    // Remove emojis from notification messages
    const cleanMessage = message.replace(/[✅❌🔒]/g, '').trim();
    setNotification({ message: cleanMessage, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const generateRSAKeys = async () => {
    console.log('generateRSAKeys called');
    if (loadingFlags.rsa) {
      console.log('RSA request already in progress, skipping');
      return;
    }

    setLoadingFlags((prev) => ({ ...prev, rsa: true }));
    try {
      console.log('Calling keysAPI.generateRSA...');
      const response = await keysAPI.generateRSA(2048);
      console.log('RSA response:', response);
      showNotification('RSA-2048 keys generated successfully with quantum seeding!', 'success');
      console.log('RSA Keys:', response.data);
      fetchStats(); // Refresh stats
    } catch (error) {
      console.error('RSA generation error:', error);
      console.error('Error response:', error.response);
      
      // Handle 401 - token expired/invalid
      if (error.response?.status === 401) {
        showNotification('Session expired. Please login again.', 'error');
        setTimeout(() => {
          logout();
          navigate('/login');
        }, 2000);
      } else {
        showNotification('Failed to generate RSA keys: ' + (error.response?.data?.error || 'Unknown error'), 'error');
      }
    } finally {
      console.log('Resetting RSA loading state');
      setLoadingFlags((prev) => ({ ...prev, rsa: false }));
    }
  };

  const generateQKDKey = async () => {
    if (loadingFlags.qkd) {
      return;
    }

    setLoadingFlags((prev) => ({ ...prev, qkd: true }));
    try {
      const response = await keysAPI.generateQKD(256);
      showNotification('QKD key generated successfully using BB84 protocol!', 'success');
      console.log('QKD Key:', response.data);
      fetchStats(); // Refresh stats
    } catch (error) {
      if (error.response?.status === 401) {
        showNotification('Session expired. Please login again.', 'error');
        setTimeout(() => {
          logout();
          navigate('/login');
        }, 2000);
      } else {
        showNotification('Failed to generate QKD key: ' + (error.response?.data?.error || 'Unknown error'), 'error');
      }
    } finally {
      setLoadingFlags((prev) => ({ ...prev, qkd: false }));
    }
  };

  const generateEntangledKeys = async () => {
    if (loadingFlags.ent) {
      return;
    }

    setLoadingFlags((prev) => ({ ...prev, ent: true }));
    try {
      const response = await keysAPI.generateEntanglement(256);
      showNotification('Entangled key pair generated successfully!', 'success');
      console.log('Entangled Keys:', response.data);
      fetchStats(); // Refresh stats
    } catch (error) {
      if (error.response?.status === 401) {
        showNotification('Session expired. Please login again.', 'error');
        setTimeout(() => {
          logout();
          navigate('/login');
        }, 2000);
      } else {
        showNotification('Failed to generate entangled keys: ' + (error.response?.data?.error || 'Unknown error'), 'error');
      }
    } finally {
      setLoadingFlags((prev) => ({ ...prev, ent: false }));
    }
  };

  const generatePQCKeys = async () => {
    if (loadingFlags.pqc) {
      return;
    }

    setLoadingFlags((prev) => ({ ...prev, pqc: true }));
    try {
      const response = await keysAPI.generatePQC();
      showNotification('Post-Quantum Cryptography keys generated successfully!', 'success');
      console.log('PQC Keys:', response.data);
      fetchStats(); // Refresh stats
    } catch (error) {
      if (error.response?.status === 401) {
        showNotification('Session expired. Please login again.', 'error');
        setTimeout(() => {
          logout();
          navigate('/login');
        }, 2000);
      } else {
        showNotification('Failed to generate PQC keys: ' + (error.response?.data?.error || 'Unknown error'), 'error');
      }
    } finally {
      setLoadingFlags((prev) => ({ ...prev, pqc: false }));
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-blue-900 to-gray-900">
      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 p-4 rounded-lg shadow-lg max-w-md animate-slide-in ${
          notification.type === 'success' ? 'bg-green-900/90 text-green-100 border border-green-500/30' : 
          'bg-red-900/90 text-red-100 border border-red-500/30'
        }`}>
          <div className="flex items-start">
            <span className="text-lg mr-3 font-bold">{notification.type === 'success' ? '✓' : '✕'}</span>
            <p className="text-sm font-medium">{notification.message}</p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="bg-black/30 backdrop-blur-sm border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center">
            <div className="w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-600 rounded-xl flex items-center justify-center mr-3">
              <span className="text-white font-bold">Q</span>
            </div>
            <h1 className="text-2xl font-bold text-white">Quantum Encryption</h1>
          </div>
          <div className="flex items-center space-x-4">
            <span className="text-white/80">Welcome, <span className="font-semibold text-white">{user?.username}</span></span>
            <button
              onClick={handleLogout}
              className="px-4 py-2 text-sm text-red-300 hover:text-red-200 font-medium border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-white mb-2">Dashboard</h2>
          <p className="text-white/60">Manage your quantum-encrypted files and keys</p>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <div className="quantum-card cursor-pointer" onClick={() => navigate('/files')}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white/60 text-sm font-medium">My Files</p>
                <p className="text-3xl font-bold text-white mt-1">{stats.files}</p>
              </div>
              <div className="w-12 h-12 bg-blue-500/20 rounded-lg flex items-center justify-center border border-blue-500/30">
                <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="quantum-card cursor-pointer hover:scale-105 transition-transform" onClick={() => navigate('/keys')}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white/60 text-sm font-medium">Quantum Keys</p>
                <p className="text-3xl font-bold text-white mt-1">{stats.keys}</p>
              </div>
              <div className="w-12 h-12 bg-purple-500/20 rounded-lg flex items-center justify-center border border-purple-500/30">
                <svg className="w-6 h-6 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                </svg>
              </div>
            </div>
            <button className="mt-3 text-sm text-blue-400 hover:text-blue-300 font-semibold">
              View All Keys →
            </button>
          </div>

          <div className="quantum-card cursor-pointer" onClick={() => navigate('/shared')}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-white/60 text-sm font-medium">Shared Files</p>
                <p className="text-3xl font-bold text-white mt-1">{stats.shares}</p>
              </div>
              <div className="w-12 h-12 bg-green-500/20 rounded-lg flex items-center justify-center border border-green-500/30">
                <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                </svg>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="quantum-card mb-8" style={{ transform: 'none' }}>
          <h3 className="text-xl font-bold text-white mb-4">Quick Actions</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <button 
              onClick={generateRSAKeys}
              disabled={loadingFlags.rsa}
              className="quantum-btn text-center py-6 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-blue-500/40 via-blue-600/40 to-purple-500/30 rounded-lg flex items-center justify-center border border-blue-300/40 backdrop-blur-sm">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <span className="block font-semibold">
                {loadingFlags.rsa ? 'Generating...' : 'Generate RSA Keys'}
              </span>
              <span className="block text-sm text-white/50 mt-1">2048-bit with Quantum Seeding</span>
            </button>
            <button 
              onClick={generateQKDKey}
              disabled={loadingFlags.qkd}
              className="quantum-btn text-center py-6 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-purple-500/40 via-indigo-600/40 to-fuchsia-500/30 rounded-lg flex items-center justify-center border border-purple-300/40 backdrop-blur-sm">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <span className="block font-semibold">
                {loadingFlags.qkd ? 'Generating...' : 'Generate QKD Key'}
              </span>
              <span className="block text-sm text-white/50 mt-1">BB84 Protocol</span>
            </button>
            <button 
              onClick={generateEntangledKeys}
              disabled={loadingFlags.ent}
              className="quantum-btn text-center py-6 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-pink-500/40 via-rose-500/40 to-purple-500/30 rounded-lg flex items-center justify-center border border-pink-300/40 backdrop-blur-sm">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                </svg>
              </div>
              <span className="block font-semibold">
                {loadingFlags.ent ? 'Generating...' : 'Generate Entangled Keys'}
              </span>
              <span className="block text-sm text-white/50 mt-1">Quantum Entanglement</span>
            </button>
            <button 
              onClick={generatePQCKeys}
              disabled={loadingFlags.pqc}
              className="quantum-btn text-center py-6 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-cyan-500/40 via-teal-600/40 to-emerald-500/30 rounded-lg flex items-center justify-center border border-cyan-300/40 backdrop-blur-sm">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <span className="block font-semibold">
                {loadingFlags.pqc ? 'Generating...' : 'Generate PQC Keys'}
              </span>
              <span className="block text-sm text-white/50 mt-1">Post-Quantum (Kyber)</span>
            </button>
          </div>
        </div>

        {/* Info Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="quantum-card hover:scale-105 transition-transform cursor-pointer" onClick={() => navigate('/lab')}>
            <div className="flex items-start">
              <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center mr-4">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-white mb-2">Quantum Lab</h3>
                <p className="text-white/60 text-sm leading-relaxed mb-4">
                  Explore quantum key distribution protocols with interactive demonstrations of BB84 and quantum entanglement.
                </p>
                <span className="text-blue-400 text-sm font-semibold hover:text-blue-300">
                  Open Lab →
                </span>
              </div>
            </div>
          </div>

          <div
            className="quantum-card hover:scale-105 transition-transform cursor-pointer"
            onClick={() => navigate('/integrity')}
          >
            <div className="flex items-start">
              <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-cyan-600 rounded-lg flex items-center justify-center mr-4 border border-white/20">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-white mb-1">Quantum Integrity</h3>
                <p className="text-white/60 text-sm leading-relaxed mb-3">
                  Review QKD health, entanglement locks, and automated anomaly scoring in one place.
                </p>
                <div className="flex items-center gap-4 text-xs text-white/70">
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-rose-300" />
                    Critical: {integritySummary?.critical ?? '–'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-amber-300" />
                    Warnings: {integritySummary?.warning ?? '–'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-sky-300" />
                    Info: {integritySummary?.info ?? '–'}
                  </span>
                </div>
                <span className="block text-emerald-300 text-sm font-semibold mt-3">
                  Open Integrity Center →
                </span>
              </div>
            </div>
          </div>

          <div
            className="quantum-card hover:scale-105 transition-transform cursor-pointer"
            onClick={() => navigate('/decrypt')}
          >
            <div className="flex items-start">
              <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-pink-600 rounded-lg flex items-center justify-center mr-4 border border-white/20">
                <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                </svg>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-white mb-1">Manual Decrypt</h3>
                <p className="text-white/60 text-sm leading-relaxed mb-3">
                  Decrypt .enc files using your exported keys. Useful for disaster recovery or key verification.
                </p>
                <div className="flex items-center gap-3 text-xs text-white/70 mb-2">
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-purple-400" />
                    RSA Keys
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-cyan-400" />
                    QKD Keys
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-2 w-2 rounded-full bg-pink-400" />
                    Entanglement
                  </span>
                </div>
                <span className="block text-purple-300 text-sm font-semibold">
                  Open Decryption Tool →
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Dashboard;
