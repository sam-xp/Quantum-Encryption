// components/Keys/KeysList.jsx
// Keys management and visualization component

import { useState, useEffect } from 'react';
import { keysAPI } from '../../services/api';
import { useNavigate } from 'react-router-dom';

function KeysList() {
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedKey, setSelectedKey] = useState(null);
  const [notification, setNotification] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    fetchKeys();
  }, []);

  const fetchKeys = async () => {
    try {
      const response = await keysAPI.getMyKeys();
      setKeys(response.data.keys);
    } catch (error) {
      console.error('Failed to fetch keys:', error);
      showNotification('Failed to load keys', 'error');
    } finally {
      setLoading(false);
    }
  };

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const downloadKey = async (keyId, keyName) => {
    try {
      const response = await keysAPI.downloadKey(keyId);
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', keyName + '.key');
      document.body.appendChild(link);
      link.click();
      link.remove();
      showNotification(`Downloaded ${keyName}`, 'success');
    } catch (error) {
      showNotification('Failed to download key', 'error');
    }
  };

  const deleteKey = async (keyId, keyName) => {
    try {
      await keysAPI.deleteKey(keyId);
      showNotification(`Deleted ${keyName}`, 'success');
      fetchKeys(); // Refresh list
    } catch (error) {
      console.error('Delete key error:', error);
      showNotification('Failed to delete key', 'error');
    }
  };

  const getKeyIcon = (keyType) => {
    const icons = {
      'rsa_private': (
        <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      ),
      'rsa_public': (
        <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
        </svg>
      ),
      'qkd_shared': (
        <svg className="w-8 h-8 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
        </svg>
      ),
      'entanglement_alice': (
        <svg className="w-8 h-8 text-pink-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
        </svg>
      ),
      'entanglement_bob': (
        <svg className="w-8 h-8 text-pink-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
        </svg>
      ),
      'pqc_public': (
        <svg className="w-8 h-8 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
      'pqc_secret': (
        <svg className="w-8 h-8 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
      ),
    };
    return icons[keyType] || (
      <svg className="w-8 h-8 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
      </svg>
    );
  };

  const getKeyColor = (keyType) => {
    const colors = {
      'rsa_private': 'from-blue-900/40 to-blue-800/30 border-blue-500/30',
      'rsa_public': 'from-green-900/40 to-green-800/30 border-green-500/30',
      'qkd_shared': 'from-purple-900/40 to-purple-800/30 border-purple-500/30',
      'entanglement_alice': 'from-pink-900/40 to-pink-800/30 border-pink-500/30',
      'entanglement_bob': 'from-pink-900/40 to-pink-800/30 border-pink-500/30',
      'pqc_public': 'from-cyan-900/40 to-cyan-800/30 border-cyan-500/30',
      'pqc_secret': 'from-teal-900/40 to-teal-800/30 border-teal-500/30',
    };
    return colors[keyType] || 'from-gray-900/40 to-gray-800/30 border-gray-500/30';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white/60">Loading keys...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6">
      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 p-4 rounded-xl shadow-2xl max-w-md animate-slide-in ${
          notification.type === 'success' 
            ? 'bg-gradient-to-r from-green-900/90 to-green-800/90 text-green-100 border border-green-500/30' 
            : 'bg-gradient-to-r from-red-900/90 to-red-800/90 text-red-100 border border-red-500/30'
        }`}>
          <div className="flex items-center">
            <span className="mr-2 font-bold">{notification.type === 'success' ? '✓' : '✕'}</span>
            {notification.message}
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto pt-4">
        {/* Back Button */}
        <button
          onClick={() => navigate('/dashboard')}
          className="mb-6 flex items-center gap-2 text-white/60 hover:text-white transition-colors group"
        >
          <svg className="w-5 h-5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Dashboard
        </button>

        {/* Header */}
        <div className="quantum-header mb-8">
          <div>
            <h1 className="text-4xl font-bold text-white mb-2">My Quantum Keys</h1>
            <p className="text-xl text-white/70">Manage your quantum-generated encryption keys</p>
          </div>
        </div>

        {keys.length === 0 ? (
          <div className="quantum-card text-center py-16">
            <div className="w-24 h-24 mx-auto mb-6 icon-container">
              <svg className="w-12 h-12 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
            <h3 className="text-2xl font-bold text-white mb-3">No Keys Yet</h3>
            <p className="text-white/60 mb-8 text-lg">Generate your first quantum key to get started</p>
            <button 
              onClick={() => navigate('/dashboard')}
              className="quantum-btn"
            >
              Go to Dashboard
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {keys.map((key) => (
              <div 
                key={key.id} 
                className={`quantum-card bg-gradient-to-br ${getKeyColor(key.key_type)} cursor-pointer hover:scale-105 transition-all duration-300`}
                onClick={() => setSelectedKey(key)}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center">
                    <div className="mr-3 icon-container w-12 h-12">
                      {getKeyIcon(key.key_type)}
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-lg">{key.key_name}</h3>
                      <p className="text-sm text-white/60">{key.key_type.replace(/_/g, ' ').toUpperCase()}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-sm text-white/60 mb-4 bg-black/20 p-3 rounded-lg">
                  <div className="flex items-center">
                    <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    Created: {new Date(key.created_at).toLocaleDateString()}
                  </div>
                  {key.expires_at && (
                    <div className="flex items-center">
                      <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      Expires: {new Date(key.expires_at).toLocaleDateString()}
                    </div>
                  )}
                </div>

                <div className="text-center text-white/40 text-sm">
                  Click to view details
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Key Details Modal */}
        {selectedKey && (
          <div 
            className="modal-backdrop animate-fade-in"
            onClick={() => setSelectedKey(null)}
          >
            <div 
              className="quantum-card max-w-3xl w-full max-h-[90vh] overflow-y-auto animate-fade-in"
              onClick={(e) => e.stopPropagation()}
              style={{ position: 'relative', zIndex: 1 }}
            >
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-center gap-4">
                  <div className="icon-container w-16 h-16">
                    {getKeyIcon(selectedKey.key_type)}
                  </div>
                  <div>
                    <h2 className="text-3xl font-bold text-white mb-1">{selectedKey.key_name}</h2>
                    <p className="text-white/60 text-lg">{selectedKey.key_type.replace(/_/g, ' ').toUpperCase()}</p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    console.log('Close button clicked');
                    e.stopPropagation();
                    setSelectedKey(null);
                  }}
                  className="text-white/40 hover:text-white transition-colors text-4xl leading-none p-2 hover:bg-white/10 rounded-lg cursor-pointer"
                  type="button"
                  style={{ zIndex: 10 }}
                >
                  ×
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <h3 className="font-semibold text-white text-lg mb-3">Key Details</h3>
                  <div className="bg-black/30 p-5 rounded-xl space-y-3 text-sm border border-white/10">
                    <div className="flex justify-between">
                      <span className="text-white/60">Key ID:</span>
                      <span className="text-white font-mono">{selectedKey.id}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/60">Created:</span>
                      <span className="text-white">{new Date(selectedKey.created_at).toLocaleString()}</span>
                    </div>
                    {selectedKey.expires_at && (
                      <div className="flex justify-between">
                        <span className="text-white/60">Expires:</span>
                        <span className="text-white">{new Date(selectedKey.expires_at).toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </div>

                {selectedKey.key_metadata && (
                  <div>
                    <h3 className="font-semibold text-white text-lg mb-3">Quantum Metadata</h3>
                    <div className="bg-black/30 p-5 rounded-xl border border-white/10">
                      <pre className="text-xs text-white/80 overflow-x-auto font-mono">
                        {JSON.stringify(selectedKey.key_metadata, null, 2)}
                      </pre>
                    </div>
                  </div>
                )}

                <div className="flex gap-3 pt-4">
                  <button
                    type="button"
                    onClick={(e) => {
                      console.log('Download button clicked');
                      e.stopPropagation();
                      downloadKey(selectedKey.id, selectedKey.key_name);
                      setSelectedKey(null);
                    }}
                    className="quantum-btn flex-1 flex items-center justify-center gap-2 cursor-pointer"
                    style={{ zIndex: 10 }}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Download Key
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      console.log('Delete button clicked');
                      e.stopPropagation();
                      if (window.confirm(`Are you sure you want to delete "${selectedKey.key_name}"?`)) {
                        console.log('Delete confirmed, calling deleteKey');
                        deleteKey(selectedKey.id, selectedKey.key_name);
                        setSelectedKey(null);
                      }
                    }}
                    className="px-8 py-3 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 rounded-xl transition-all font-semibold flex items-center gap-2 cursor-pointer"
                    style={{ zIndex: 10 }}
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default KeysList;

