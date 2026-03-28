// components/Files/MyFiles.jsx
// My Files page - upload, view, and manage encrypted files

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { filesAPI, keysAPI } from '../../services/api';
import socketService from '../../services/socket';

function MyFiles() {
  const [files, setFiles] = useState([]);
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [encryptionType, setEncryptionType] = useState('rsa');
  const [notification, setNotification] = useState(null);
  const [shareModal, setShareModal] = useState(null);
  const [recipientUsername, setRecipientUsername] = useState('');
  const [qkdVariant, setQkdVariant] = useState('bb84');
  const [channelNoise, setChannelNoise] = useState(0.02);
  const [entangledAccess, setEntangledAccess] = useState(false);
  const [useQuantumProvenance, setUseQuantumProvenance] = useState(false);
  const [storageVariant, setStorageVariant] = useState('bb84');
  const [storageNoise, setStorageNoise] = useState(0.02);
  const navigate = useNavigate();

  useEffect(() => {
    fetchData();

    // === PRIMARY: WebSocket event listeners ===
    const handleFilesUpdated = (data) => {
      console.log('[MyFiles] socket:files_updated', data);
      fetchData();
    };

    const handleFileDownloaded = (data) => {
      console.log('[MyFiles] socket:file_downloaded', data);
      showNotification(data.message || `${data.recipient} downloaded "${data.filename}"`, 'info');
      fetchData();
    };

    socketService.on('files_updated', handleFilesUpdated);
    socketService.on('file_downloaded', handleFileDownloaded);

    // === FALLBACK 1: Re-fetch on socket reconnection ===
    const handleReconnect = () => {
      console.log('[MyFiles] Socket reconnected — re-fetching');
      fetchData();
    };
    socketService.onReconnect(handleReconnect);

    // === FALLBACK 2: Re-fetch when browser tab becomes visible ===
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // === FALLBACK 3: Gentle polling every 15s while tab is visible ===
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchData();
      }
    }, 15000);

    return () => {
      socketService.off('files_updated', handleFilesUpdated);
      socketService.off('file_downloaded', handleFileDownloaded);
      socketService.offReconnect(handleReconnect);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (useQuantumProvenance) {
      setSelectedKey('');
    }
  }, [useQuantumProvenance]);

  const fetchData = async () => {
    try {
      const [filesRes, keysRes] = await Promise.all([
        filesAPI.getMyFiles(),
        keysAPI.getMyKeys()
      ]);
      setFiles(filesRes.data.files);
      setKeys(keysRes.data.keys);
    } catch (error) {
      console.error('Failed to fetch data:', error);
      showNotification('Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };

  const deriveEncryptionType = (keyType = '') => {
    if (!keyType) return 'rsa';
    if (keyType.startsWith('rsa')) return 'rsa';
    if (keyType.startsWith('qkd')) return 'qkd';
    if (keyType.startsWith('entanglement')) return 'entanglement';
    return 'rsa';
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    console.log('File selected:', file);
    if (file) {
      // Check file size (100MB limit)
      if (file.size > 100 * 1024 * 1024) {
        showNotification('File too large (max 100MB)', 'error');
        return;
      }
      setSelectedFile(file);
      console.log('File set:', file.name, file.size);
    }
  };

  const handleKeyChange = (event) => {
    const keyId = event.target.value;
    setSelectedKey(keyId);
    const selected = keys.find((key) => String(key.id) === String(keyId));
    if (selected) {
      setEncryptionType(deriveEncryptionType(selected.key_type));
    }
  };

  const handleUpload = async () => {
    console.log('Upload clicked - File:', selectedFile?.name, 'Key:', selectedKey);
    
    if (!selectedFile || (!useQuantumProvenance && !selectedKey)) {
      showNotification('Please select a file and the required key settings', 'error');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (useQuantumProvenance) {
        formData.append('quantum_provenance', 'true');
        formData.append('quantum_variant', storageVariant);
        formData.append('quantum_channel_noise', storageNoise);
      } else {
        formData.append('key_id', selectedKey);
        formData.append('encryption_type', encryptionType);
      }

      console.log('Uploading file with key_id:', selectedKey);
      const response = await filesAPI.uploadFile(formData);
      console.log('Upload response:', response.data);
      const provenance = response.data?.quantum_provenance;
      if (provenance?.enabled) {
        const qber = provenance.error_rate != null ? `${(provenance.error_rate * 100).toFixed(2)}%` : 'n/a';
        showNotification(`Quantum-seeded upload complete | Variant ${provenance.variant.toUpperCase()} | Security ${provenance.security_level} | QBER ${qber}`, 'success');
      } else {
        showNotification('File encrypted and uploaded successfully!', 'success');
      }
      setSelectedFile(null);
      setSelectedKey('');
      if (useQuantumProvenance) {
        setStorageVariant('bb84');
        setStorageNoise(0.02);
        setUseQuantumProvenance(false);
      }
      setEncryptionType('rsa');
      // Reset file input
      document.getElementById('file-input').value = '';
      fetchData();
    } catch (error) {
      console.error('Upload error:', error);
      const errorMsg = error.response?.data?.error || 'Failed to upload file';
      showNotification(errorMsg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (fileId, filename) => {
    try {
      showNotification('Decrypting and downloading...', 'success');
      const response = await filesAPI.downloadFile(fileId);
      
      // Create blob and download
      const blob = new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      showNotification(`Downloaded ${filename}`, 'success');
    } catch (error) {
      showNotification('Failed to download file', 'error');
    }
  };

  const handleDownloadEncrypted = async (fileId, filename) => {
    try {
      showNotification('Downloading encrypted file...', 'success');
      const response = await filesAPI.downloadEncrypted(fileId);
      
      // Create blob and download with .enc extension
      const blob = new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${filename}.enc`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      showNotification(`Downloaded encrypted: ${filename}.enc`, 'success');
    } catch (error) {
      showNotification('Failed to download encrypted file', 'error');
    }
  };

  const handleShare = async () => {
    if (!shareModal || !recipientUsername) {
      showNotification('Please enter recipient username', 'error');
      return;
    }

    try {
      // Show quantum protocol progress
      const variantLabel = qkdVariant === 'bb84+decoy' ? 'BB84 + Decoy' : 'BB84';
      showNotification(`Establishing quantum channel with ${variantLabel}...`, 'success');
      
      const response = await filesAPI.shareFile(shareModal.id, recipientUsername, {
        qkd_variant: qkdVariant,
        channel_noise: Number(channelNoise.toFixed(3)),
        entangled_access: entangledAccess
      });
      
      // Show success with QKD metadata
      const qkdInfo = response.data.qkd_metadata;
      if (qkdInfo) {
  const variantLabelResolved = (qkdInfo.variant || qkdVariant) === 'bb84+decoy' ? 'Decoy' : 'Standard';
  let message = `File shared via ${qkdInfo.protocol} [${variantLabelResolved}] | Security: ${qkdInfo.security_level} | QBER: ${qkdInfo.error_rate}`;
        if (response.data.entanglement) {
          message += ' | Entangled lock enabled';
        }
        showNotification(message, 'success');
      } else {
        showNotification(`File shared with ${recipientUsername}`, 'success');
      }

      closeShareModal();
    } catch (error) {
      showNotification(error.response?.data?.error || 'Failed to share file', 'error');
    }
  };

  const closeShareModal = () => {
    setShareModal(null);
    setRecipientUsername('');
    setQkdVariant('bb84');
    setChannelNoise(0.02);
    setEntangledAccess(false);
  };

  const handleDelete = async (fileId, filename) => {
    if (!window.confirm(`Delete "${filename}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await filesAPI.deleteFile(fileId);
      showNotification('File deleted successfully', 'success');
      fetchData();
    } catch (error) {
      showNotification('Failed to delete file', 'error');
    }
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString();
  };

  const getEncryptionIcon = (type) => {
    if (type === 'rsa') {
      return (
        <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      );
    }
    return (
      <svg className="w-5 h-5 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white/60">Loading files...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6">
      {/* Notification */}
      {notification && (
        <div className={`fixed top-4 right-4 z-50 p-4 rounded-xl shadow-2xl max-w-md animate-slide-in ${
          notification.type === 'success' 
            ? 'bg-gradient-to-r from-green-900/90 to-green-800/90 text-green-100 border border-green-500/30' 
            : 'bg-gradient-to-r from-red-900/90 to-red-800/90 text-red-100 border border-red-500/30'
        }`}>
          {notification.message}
        </div>
      )}

      {/* Share Modal */}
      {shareModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[9999]" onClick={closeShareModal}>
          <div className="quantum-card max-w-lg w-full relative z-[10000]" onClick={(e) => e.stopPropagation()} style={{ position: 'relative', zIndex: 10000 }}>
            <h3 className="text-2xl font-bold text-white mb-4">Share File</h3>
            <p className="text-white/70 mb-4">Share "{shareModal.original_filename}" with another user</p>
            
            <input
              type="text"
              placeholder="Recipient username"
              value={recipientUsername}
              onChange={(e) => setRecipientUsername(e.target.value)}
              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/30 focus:outline-none focus:ring-2 focus:ring-purple-500/50 mb-4"
              style={{ position: 'relative', zIndex: 10001 }}
            />
            
            <div className="space-y-4 mb-4" style={{ position: 'relative', zIndex: 10001 }}>
              <div>
                <label className="block text-sm font-semibold text-white/80 mb-2">QKD Variant</label>
                <select
                  value={qkdVariant}
                  onChange={(e) => setQkdVariant(e.target.value)}
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                >
                  <option value="bb84">BB84 (Standard)</option>
                  <option value="bb84+decoy">BB84 + Decoy States</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold text-white/80 mb-2">Simulated Channel Noise ({(channelNoise * 100).toFixed(0)}%)</label>
                <input
                  type="range"
                  min="0"
                  max="0.15"
                  step="0.01"
                  value={channelNoise}
                  onChange={(e) => setChannelNoise(parseFloat(e.target.value))}
                  className="w-full accent-purple-400"
                />
              </div>

              <label className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={entangledAccess}
                  onChange={(e) => setEntangledAccess(e.target.checked)}
                  className="mt-1 h-4 w-4 text-purple-500 border-white/30 rounded focus:ring-purple-500/60"
                />
                <div>
                  <p className="text-sm font-semibold text-white">Require entangled access lock</p>
                  <p className="text-xs text-white/60">Both parties must confirm correlated measurements before the recipient can download.</p>
                </div>
              </label>
            </div>
            
            <div className="flex gap-3" style={{ position: 'relative', zIndex: 10001 }}>
              <button onClick={handleShare} className="flex-1 quantum-btn" style={{ position: 'relative', zIndex: 10002 }}>
                Share
              </button>
              <button onClick={closeShareModal} className="flex-1 px-4 py-3 bg-white/10 hover:bg-white/20 rounded-xl transition-all" style={{ position: 'relative', zIndex: 10002 }}>
                Cancel
              </button>
            </div>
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
          <h1 className="text-4xl font-bold text-white mb-2">My Files</h1>
          <p className="text-xl text-white/70">Upload and manage your encrypted files</p>
        </div>

        {/* Upload Section */}
        <div className="quantum-card mb-8">
          <h2 className="text-2xl font-bold text-white mb-6">Upload New File</h2>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-white/80 mb-2">Select File (Max 100MB)</label>
              <div className="relative">
                <input
                  id="file-input"
                  type="file"
                  onChange={handleFileSelect}
                  className="block w-full text-sm text-white/80
                    file:mr-4 file:py-3 file:px-6
                    file:rounded-xl file:border-0
                    file:text-sm file:font-semibold
                    file:bg-purple-600 file:text-white
                    hover:file:bg-purple-700
                    file:cursor-pointer
                    border border-white/20 rounded-xl
                    bg-slate-800 p-3
                    cursor-pointer"
                />
              </div>
              {selectedFile && (
                <div className="mt-3 p-3 bg-green-900/30 border border-green-500/30 rounded-xl">
                  <p className="text-sm text-green-200 font-medium">
                    ✓ {selectedFile.name} ({formatFileSize(selectedFile.size)})
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="key-select" className="block text-sm font-semibold text-white/80 mb-2">
                Encryption Key {keys.length > 0 && `(${keys.length} available)`}
              </label>
              <div className="relative">
                <select
                  id="key-select"
                  value={selectedKey}
                  onChange={handleKeyChange}
                  disabled={useQuantumProvenance}
                  className={`w-full px-4 py-3.5 bg-slate-800 border-2 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-purple-500 appearance-none transition-all ${useQuantumProvenance ? 'opacity-40 cursor-not-allowed border-white/10' : 'border-white/20 cursor-pointer hover:border-white/30'}`}
                  style={{ 
                    backgroundImage: `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%23ffffff' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`,
                    backgroundPosition: 'right 0.75rem center',
                    backgroundRepeat: 'no-repeat',
                    backgroundSize: '1.5em 1.5em',
                    paddingRight: '3rem'
                  }}
                >
                  <option value="" className="bg-slate-800 text-gray-400 py-2">
                    {keys.length === 0 ? 'No keys available' : 'Select a key...'}
                  </option>
                  {keys
                    .filter(key => {
                      // Filter out keys that should NOT be used for encryption:
                      // - RSA PRIVATE keys (encryption needs PUBLIC key)
                      // - PQC SECRET keys (encryption needs PUBLIC key)
                      const invalidForEncryption = ['rsa_private', 'pqc_secret'];
                      return !invalidForEncryption.includes(key.key_type);
                    })
                    .map(key => {
                      // Add helpful labels for key purpose
                      let purposeHint = '';
                      if (key.key_type === 'rsa_public') purposeHint = ' [Encrypt]';
                      if (key.key_type === 'qkd_shared') purposeHint = ' [Symmetric]';
                      if (key.key_type.startsWith('entanglement')) purposeHint = ' [Quantum]';
                      if (key.key_type === 'pqc_public') purposeHint = ' [Post-Quantum]';
                      
                      return (
                        <option 
                          key={key.id} 
                          value={key.id} 
                          className="bg-slate-800 text-white py-2"
                        >
                          {key.key_name || key.name || `Key #${key.id}`} ({key.key_type.toUpperCase()}){purposeHint}
                        </option>
                      );
                    })}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                  <svg className="w-5 h-5 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </div>
              {!useQuantumProvenance && keys.length === 0 && (
                <p className="mt-2 text-sm text-yellow-400 flex items-center gap-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  No keys available. Generate a key first from the Dashboard.
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-3 cursor-pointer">
              <input
                type="checkbox"
                checked={useQuantumProvenance}
                onChange={(e) => setUseQuantumProvenance(e.target.checked)}
                className="mt-1 h-4 w-4 text-purple-500 border-white/30 rounded focus:ring-purple-500/60"
              />
              <div>
                <p className="text-sm font-semibold text-white">Seed storage encryption with quantum QKD</p>
                <p className="text-xs text-white/60">Derive a fresh symmetric key via simulated BB84 before encrypting the file. Key metadata is logged in telemetry for provenance.</p>
              </div>
            </label>

            {useQuantumProvenance && (
              <div className="space-y-4 bg-white/5 border border-white/10 rounded-xl px-4 py-4">
                <div>
                  <label className="block text-sm font-semibold text-white/80 mb-2">QKD Variant</label>
                  <select
                    value={storageVariant}
                    onChange={(e) => setStorageVariant(e.target.value)}
                    className="w-full px-4 py-3 bg-slate-900 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                  >
                    <option value="bb84">BB84 (Standard)</option>
                    <option value="bb84+decoy">BB84 + Decoy States</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-white/80 mb-2">Simulated Channel Noise ({(storageNoise * 100).toFixed(0)}%)</label>
                  <input
                    type="range"
                    min="0"
                    max="0.15"
                    step="0.01"
                    value={storageNoise}
                    onChange={(e) => setStorageNoise(parseFloat(e.target.value))}
                    className="w-full accent-purple-400"
                  />
                </div>
                <p className="text-xs text-white/60">
                  Higher noise increases QBER and may downgrade security level. Telemetry is recorded under your account for audit.
                </p>
              </div>
            )}

            <button
              onClick={handleUpload}
              disabled={!selectedFile || (!useQuantumProvenance && !selectedKey) || uploading}
              className="quantum-btn w-full disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? 'Encrypting and Uploading...' : 'Encrypt & Upload'}
            </button>
          </div>
        </div>

        {/* Files List */}
        <div>
          <h2 className="text-2xl font-bold text-white mb-6">Uploaded Files</h2>
          
          {files.length === 0 ? (
            <div className="quantum-card text-center py-16">
              <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-blue-600/20 to-purple-600/20 rounded-2xl flex items-center justify-center">
                <svg className="w-12 h-12 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-white mb-2">No Files Yet</h3>
              <p className="text-white/60">Upload your first encrypted file above</p>
            </div>
          ) : (
            <div className="grid gap-4">
              {files.map(file => (
                <div key={file.id} className="quantum-card hover:border-purple-500/30 transition-all relative z-10">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 flex-1">
                      <div className="w-12 h-12 bg-gradient-to-br from-blue-600/20 to-purple-600/20 rounded-xl flex items-center justify-center">
                        <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold text-white">{file.original_filename}</h3>
                        <div className="flex items-center gap-4 mt-1 text-sm text-white/60">
                          <span className="flex items-center gap-1">
                            {getEncryptionIcon(file.encryption_type)}
                            {file.encryption_type.toUpperCase()}
                          </span>
                          <span>{formatFileSize(file.file_size)}</span>
                          <span>{formatDate(file.created_at)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2" style={{ position: 'relative', zIndex: 100 }}>
                      <button
                        onClick={() => {
                          console.log('Download clicked:', file.id, file.original_filename);
                          handleDownload(file.id, file.original_filename);
                        }}
                        style={{ position: 'relative', zIndex: 101 }}
                        className="p-3 bg-blue-600/20 hover:bg-blue-600/30 rounded-xl transition-all cursor-pointer"
                        title="Download (Decrypted)"
                      >
                        <svg className="w-5 h-5 text-blue-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                        </svg>
                      </button>
                      
                      <button
                        onClick={() => {
                          console.log('Download encrypted clicked:', file.id, file.original_filename);
                          handleDownloadEncrypted(file.id, file.original_filename);
                        }}
                        style={{ position: 'relative', zIndex: 101 }}
                        className="p-3 bg-teal-600/20 hover:bg-teal-600/30 rounded-xl transition-all cursor-pointer"
                        title="Download Encrypted (Backup)"
                      >
                        <svg className="w-5 h-5 text-teal-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                      </button>
                      
                      <button
                        onClick={() => {
                          console.log('Share clicked:', file);
                          setShareModal(file);
                        }}
                        className="p-3 bg-purple-600/20 hover:bg-purple-600/30 rounded-xl transition-all cursor-pointer"
                        title="Share"
                      >
                        <svg className="w-5 h-5 text-purple-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                        </svg>
                      </button>
                      
                      <button
                        onClick={() => {
                          console.log('Delete clicked:', file.id, file.original_filename);
                          handleDelete(file.id, file.original_filename);
                        }}
                        className="p-3 bg-red-600/20 hover:bg-red-600/30 rounded-xl transition-all cursor-pointer"
                        title="Delete"
                      >
                        <svg className="w-5 h-5 text-red-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default MyFiles;
