// components/Files/SharedFiles.jsx
// Shared Files page - view and download files shared with you

import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { filesAPI, quantumAPI } from '../../services/api';
import socketService from '../../services/socket';

function SharedFiles() {
  const [receivedFiles, setReceivedFiles] = useState([]);
  const [sentFiles, setSentFiles] = useState([]);
  const [activeTab, setActiveTab] = useState('received'); // 'received' or 'sent'
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState(null);
  const [previousFileCount, setPreviousFileCount] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sentSearchQuery, setSentSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sentCurrentPage, setSentCurrentPage] = useState(1);
  const itemsPerPage = 10;
  const navigate = useNavigate();
  const notificationTimeout = useRef(null);

  const showNotification = useCallback((message, type = 'success') => {
    console.log('[Notification]', message, type);

    if (notificationTimeout.current) {
      clearTimeout(notificationTimeout.current);
    }

    setNotification({ message, type });
    notificationTimeout.current = setTimeout(() => {
      setNotification(null);
      notificationTimeout.current = null;
    }, 5000);
  }, []);

  const fetchSharedFiles = useCallback(async ({ silent = false } = {}) => {
    try {
      const [receivedRes, sentRes] = await Promise.all([
        filesAPI.getSharedFiles(),
        filesAPI.getSentFiles()
      ]);

      const newReceivedFiles = receivedRes.data.files;
      const newFileCount = newReceivedFiles.length;
      const newestFile = newReceivedFiles[0];

      setReceivedFiles(newReceivedFiles);
      setSentFiles(sentRes.data.files || []);

      setPreviousFileCount(prev => {
        const previousCount = prev ?? 0;

        console.log('[Files] Fetch complete:', {
          previousCount,
          newCount: newFileCount,
          newReceivedFiles: newReceivedFiles.map(f => ({ id: f.id, name: f.original_filename }))
        });

        if (!silent && prev !== null && newFileCount > previousCount && newestFile) {
          console.log('[Files] New file detected:', newestFile.original_filename);
          showNotification(`New file shared: "${newestFile.original_filename}"`, 'success');
        } else if (prev === null) {
          console.log('[Files] First load, count:', newFileCount);
        }

        return newFileCount;
      });
    } catch (error) {
      console.error('Failed to fetch shared files:', error);
      if (!silent) {
        showNotification('Failed to load shared files', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => () => {
    if (notificationTimeout.current) {
      clearTimeout(notificationTimeout.current);
    }
  }, []);

  // === PRIMARY: WebSocket event listeners ===
  useEffect(() => {
    fetchSharedFiles({ silent: true });

    const handleFilesUpdated = (data) => {
      console.log('[SharedFiles] socket:files_updated', data);
      fetchSharedFiles({ silent: true });
    };

    const handleFileShared = (data) => {
      console.log('[SharedFiles] socket:file_shared', data);
      showNotification(`New file shared: "${data.filename}"`, 'success');
      fetchSharedFiles({ silent: true });
    };

    const handleShareRevoked = (data) => {
      console.log('[SharedFiles] socket:share_revoked', data);
      if (data.scope === 'recipient') {
        showNotification(`Access revoked: "${data.filename}"`, 'error');
      } else {
        showNotification(`Share revoked for "${data.filename}"`, 'info');
      }
      fetchSharedFiles({ silent: true });
    };

    const handleShareSent = (data) => {
      console.log('[SharedFiles] socket:share_sent', data);
      showNotification(data.message, 'success');
      fetchSharedFiles({ silent: true });
    };

    const handleEntanglementUpdated = (data) => {
      console.log('[SharedFiles] socket:entanglement_updated', data);
      const entStatus = data.entanglement?.status;
      if (entStatus === 'complete') {
        showNotification('Entangled lock released. Downloads re-enabled.', 'success');
      } else {
        showNotification('Entangled handshake updated.', 'info');
      }
      fetchSharedFiles({ silent: true });
    };

    const handleFileDownloaded = (data) => {
      console.log('[SharedFiles] socket:file_downloaded', data);
      showNotification(data.message || `${data.recipient} downloaded "${data.filename}"`, 'info');
      fetchSharedFiles({ silent: true });
    };

    socketService.on('files_updated', handleFilesUpdated);
    socketService.on('file_shared', handleFileShared);
    socketService.on('share_revoked', handleShareRevoked);
    socketService.on('share_sent', handleShareSent);
    socketService.on('entanglement_updated', handleEntanglementUpdated);
    socketService.on('file_downloaded', handleFileDownloaded);

    return () => {
      socketService.off('files_updated', handleFilesUpdated);
      socketService.off('file_shared', handleFileShared);
      socketService.off('share_revoked', handleShareRevoked);
      socketService.off('share_sent', handleShareSent);
      socketService.off('entanglement_updated', handleEntanglementUpdated);
      socketService.off('file_downloaded', handleFileDownloaded);
    };
  }, [fetchSharedFiles, showNotification]);

  // === FALLBACK 1: Re-fetch on socket reconnection (covers missed events) ===
  useEffect(() => {
    const handleReconnect = () => {
      console.log('[SharedFiles] Socket reconnected — re-fetching files');
      fetchSharedFiles({ silent: true });
    };
    socketService.onReconnect(handleReconnect);
    return () => socketService.offReconnect(handleReconnect);
  }, [fetchSharedFiles]);

  // === FALLBACK 2: Re-fetch when browser tab becomes visible again ===
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        console.log('[SharedFiles] Tab visible — re-fetching files');
        fetchSharedFiles({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [fetchSharedFiles]);

  // === FALLBACK 3: Gentle polling every 15s while page is visible ===
  useEffect(() => {
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchSharedFiles({ silent: true });
      }
    }, 15000);
    return () => clearInterval(poll);
  }, [fetchSharedFiles]);

  const handleDownload = async (fileId, filename) => {
    try {
      showNotification('Decrypting and downloading...', 'info');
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

    // Refresh file list to update status
    fetchSharedFiles({ silent: true });
    } catch (error) {
      showNotification('Failed to download file', 'error');
    }
  };

  const describeEntanglement = (status) => {
    if (!status) {
      return 'Pending confirmation';
    }

    switch (status) {
      case 'complete':
        return 'Unlocked';
      case 'awaiting_sender':
        return 'Waiting for sender';
      case 'awaiting_recipient':
        return 'Waiting for recipient';
      case 'pending':
        return 'Pending confirmation';
      default:
        return formatStatus(status);
    }
  };

  const handleRecipientDelete = async (fileId, filename) => {
    if (!confirm(`Remove "${filename}" from your workspace? Your local copy will be deleted.`)) {
      return;
    }

    try {
      await filesAPI.deleteFile(fileId);
      showNotification(`Removed ${filename} from your workspace`, 'success');
      fetchSharedFiles({ silent: true });
    } catch (error) {
      console.error('Failed to delete shared copy:', error);
      const backendMessage = error.response?.data?.error;
      showNotification(backendMessage || 'Failed to delete shared copy', 'error');
    }
  };

  const handleSenderDelete = async (shareId, filename, scope = 'everyone') => {
    const actionText = scope === 'me' ? 'hide this share from your sent list' : 'revoke access for everyone';
    if (!confirm(`Are you sure you want to ${actionText} for "${filename}"?`)) {
      return;
    }

    try {
      await filesAPI.revokeShare(shareId, scope);
      if (scope === 'me') {
        showNotification(`Hidden ${filename} from your sent list`, 'info');
      } else {
        showNotification(`Deleted ${filename} for everyone`, 'success');
      }
      fetchSharedFiles({ silent: true });
    } catch (error) {
      console.error('Failed to update share state:', error);
      const backendMessage = error.response?.data?.error;
      showNotification(backendMessage || 'Failed to update share state', 'error');
    }
  };

  const handleEntanglementConfirm = async (shareId) => {
    try {
      const measurement = Math.random() > 0.5 ? 1 : 0;
      const { data } = await quantumAPI.confirmEntanglement(shareId, measurement);
      if (data.status === 'pending') {
        showNotification('Entangled lock acknowledged. Waiting for the counterpart to confirm.', 'info');
      } else {
        showNotification('Entangled lock unlocked. Quantum channel ready.', 'success');
      }
      fetchSharedFiles({ silent: true });
    } catch (error) {
      console.error('Failed to confirm entanglement:', error);
      const backendMessage = error.response?.data?.error;
      showNotification(backendMessage || 'Failed to confirm entanglement handshake', 'error');
    }
  };

  // Filter files based on search query
  const filteredReceivedFiles = receivedFiles.filter(file =>
    file.original_filename.toLowerCase().includes(searchQuery.toLowerCase())
  );
  
  const filteredSentFiles = sentFiles.filter(file =>
    file.original_filename.toLowerCase().includes(sentSearchQuery.toLowerCase())
  );

  // Pagination logic for received files
  const totalPages = Math.ceil(filteredReceivedFiles.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedFiles = filteredReceivedFiles.slice(startIndex, startIndex + itemsPerPage);

  // Pagination logic for sent files
  const totalSentPages = Math.ceil(filteredSentFiles.length / itemsPerPage);
  const sentStartIndex = (sentCurrentPage - 1) * itemsPerPage;
  const paginatedSentFiles = filteredSentFiles.slice(sentStartIndex, sentStartIndex + itemsPerPage);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);
  
  useEffect(() => {
    setSentCurrentPage(1);
  }, [sentSearchQuery]);

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleString();
  };

  const formatStatus = (status) => {
    if (!status) return '';
    return status
      .split('_')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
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
          <p className="text-white/60">Loading shared files...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen p-6">
      {/* Toast Notification - Fixed Position, Highly Visible */}
      {notification && (
        <div className={`fixed top-6 right-6 z-[9999] p-5 rounded-xl shadow-2xl max-w-md animate-bounce backdrop-blur-xl border-2 ${
          notification.type === 'success' 
            ? 'bg-green-500/95 text-white border-green-300' 
            : notification.type === 'error'
            ? 'bg-red-500/95 text-white border-red-300'
            : 'bg-blue-500/95 text-white border-blue-300'
        }`}>
          <div className="flex items-center gap-3">
            {notification.type === 'success' && (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            )}
            {notification.type === 'error' && (
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
            <span className="font-semibold text-lg">{notification.message}</span>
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
          <h1 className="text-4xl font-bold text-white mb-2">Shared Files</h1>
          <p className="text-xl text-white/70">Manage files shared with you and by you</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-4 mb-6">
          <button
            onClick={() => setActiveTab('received')}
            className={`px-6 py-3 rounded-xl font-semibold transition-all ${
              activeTab === 'received'
                ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white'
                : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
          >
            Received Files ({receivedFiles.length})
          </button>
          <button
            onClick={() => setActiveTab('sent')}
            className={`px-6 py-3 rounded-xl font-semibold transition-all ${
              activeTab === 'sent'
                ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white'
                : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
          >
            Sent Files ({sentFiles.length})
          </button>
        </div>

        {/* Files List */}
        {activeTab === 'received' ? (
          <>
            {/* Search and Controls */}
            {receivedFiles.length > 0 && (
              <div className="quantum-card mb-6">
                <div className="flex items-center gap-4">
                  <div className="flex-1 relative">
                    <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search files..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-12 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>
                  <div className="text-white/60">
                    Showing {paginatedFiles.length} of {filteredReceivedFiles.length} files
                  </div>
                </div>
              </div>
            )}

            {receivedFiles.length === 0 ? (
              <div className="quantum-card text-center py-16">
                <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-purple-600/20 to-pink-600/20 rounded-2xl flex items-center justify-center">
                  <svg className="w-12 h-12 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-white mb-2">No Received Files</h3>
                <p className="text-white/60">No one has shared files with you yet</p>
              </div>
            ) : filteredReceivedFiles.length === 0 ? (
              <div className="quantum-card text-center py-16">
                <h3 className="text-xl font-semibold text-white mb-2">No Results</h3>
                <p className="text-white/60">No files match your search query</p>
              </div>
            ) : (
              <>
                <div className="grid gap-4">
                  {paginatedFiles.map(file => (
              <div key={file.share_id} className="quantum-card hover:border-purple-500/30 transition-all relative" style={{ zIndex: 10 }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4 flex-1">
                    <div className="w-12 h-12 bg-gradient-to-br from-purple-600/20 to-pink-600/20 rounded-xl flex items-center justify-center">
                      <svg className="w-6 h-6 text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>
                    
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-white">{file.original_filename}</h3>
                      <div className="flex items-center gap-4 mt-1 text-sm text-white/60">
                        <span className="flex items-center gap-1">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                          {file.sender}
                        </span>
                        <span className="flex items-center gap-1">
                          {getEncryptionIcon(file.encryption_type)}
                          {file.encryption_type.toUpperCase()}
                        </span>
                        <span>{formatFileSize(file.file_size)}</span>
                        <span>Shared: {formatDate(file.shared_at)}</span>
                        {file.status && (
                          <span className={`inline-flex h-6 items-center rounded-full px-3 text-xs font-semibold leading-none ${
                            file.status === 'entanglement_pending'
                              ? 'bg-purple-600/20 text-purple-200'
                              : file.status === 'downloaded'
                              ? 'bg-green-600/20 text-green-200'
                              : 'bg-blue-600/20 text-blue-200'
                          }`}>
                            {formatStatus(file.status)}
                          </span>
                        )}
                      </div>

                      {file.entanglement && (
                        <div className="mt-2 text-xs text-white/70 bg-purple-500/10 border border-purple-400/20 rounded-lg px-4 py-2">
                          <div className="flex items-center justify-between">
                            <span>Entangled lock: {describeEntanglement(file.entanglement.status)}</span>
                            <span>Correlation: {(file.entanglement.measured_correlation || 0).toFixed(2)}</span>
                          </div>
                        </div>
                      )}

                      {file.telemetry && file.telemetry.length > 0 && (
                        <div className="mt-2 text-xs text-white/70 bg-blue-500/10 border border-blue-400/20 rounded-lg px-4 py-2">
                          <span>
                            QBER {((file.telemetry[0].error_rate || 0) * 100).toFixed(2)}% · Sifting {((file.telemetry[0].sifting_rate || 0) * 100).toFixed(1)}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        if (file.status === 'entanglement_pending') {
                          showNotification('Complete the entangled handshake before downloading.', 'info');
                          return;
                        }
                        handleDownload(file.id, file.original_filename);
                      }}
                      disabled={file.status === 'entanglement_pending'}
                      className={`px-6 py-3 rounded-xl transition-all flex items-center gap-2 cursor-pointer ${
                        file.status === 'entanglement_pending'
                          ? 'bg-blue-600/10 text-blue-300/60 cursor-not-allowed'
                          : 'bg-blue-600/20 hover:bg-blue-600/30'
                      }`}
                      style={{ position: 'relative', zIndex: 100 }}
                    >
                      <svg className="w-5 h-5 text-blue-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      <span className="text-blue-400 font-semibold pointer-events-none">Download</span>
                    </button>
                    
                    <div className="flex flex-col sm:flex-row gap-2" style={{ position: 'relative', zIndex: 100 }}>
                      {file.status === 'entanglement_pending' && (
                        <button
                          onClick={() => handleEntanglementConfirm(file.share_id)}
                          className="px-4 py-3 bg-purple-600/20 hover:bg-purple-600/30 rounded-xl transition-all cursor-pointer flex items-center gap-2"
                          title="Confirm entanglement measurement"
                        >
                          <svg className="w-5 h-5 text-purple-300 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12l5 5L20 7" />
                          </svg>
                          <span className="text-purple-200 text-sm font-semibold pointer-events-none">Confirm entanglement</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleRecipientDelete(file.id, file.original_filename)}
                        className="px-4 py-3 bg-white/10 hover:bg-white/20 rounded-xl transition-all cursor-pointer flex items-center gap-2"
                        title="Remove from my workspace"
                      >
                        <svg className="w-5 h-5 text-white/60 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        <span className="text-white/70 text-sm font-semibold pointer-events-none">Remove from my workspace</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-4 mt-6">
                    <button
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                      className={`px-4 py-2 rounded-lg transition-all ${
                        currentPage === 1
                          ? 'bg-white/5 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>

                    <span className="text-white/60">
                      Page {currentPage} of {totalPages}
                    </span>

                    <button
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                      className={`px-4 py-2 rounded-lg transition-all ${
                        currentPage === totalPages
                          ? 'bg-white/5 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          // Sent Files Tab
          <>
            {/* Search and Controls for Sent Files */}
            {sentFiles.length > 0 && (
              <div className="quantum-card mb-6">
                <div className="flex items-center gap-4">
                  <div className="flex-1 relative">
                    <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search sent files..."
                      value={sentSearchQuery}
                      onChange={(e) => setSentSearchQuery(e.target.value)}
                      className="w-full pl-12 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-white/40 focus:outline-none focus:border-green-500/50"
                    />
                  </div>
                  <div className="text-white/60">
                    Showing {paginatedSentFiles.length} of {filteredSentFiles.length} files
                  </div>
                </div>
              </div>
            )}

            {sentFiles.length === 0 ? (
            <div className="quantum-card text-center py-16">
              <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-green-600/20 to-teal-600/20 rounded-2xl flex items-center justify-center">
                <svg className="w-12 h-12 text-white/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
              </div>
              <h3 className="text-xl font-semibold text-white mb-2">No Sent Files</h3>
              <p className="text-white/60">You haven't shared any files yet</p>
            </div>
            ) : filteredSentFiles.length === 0 ? (
              <div className="quantum-card text-center py-16">
                <h3 className="text-xl font-semibold text-white mb-2">No Results</h3>
                <p className="text-white/60">No files match your search query</p>
              </div>
            ) : (
              <>
                <div className="grid gap-4">
                  {paginatedSentFiles.map(file => (
                <div key={file.share_id} className="quantum-card hover:border-green-500/30 transition-all relative" style={{ zIndex: 10 }}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 flex-1">
                      <div className="w-12 h-12 bg-gradient-to-br from-green-600/20 to-teal-600/20 rounded-xl flex items-center justify-center">
                        <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                      </div>
                      
                      <div className="flex-1">
                        <h3 className="text-lg font-semibold text-white">{file.original_filename}</h3>
                        <div className="flex items-center gap-3 mt-1 text-sm text-white/60">
                          <span className="flex items-center gap-1">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                            </svg>
                            To: {file.recipient}
                          </span>
                          <span className="flex items-center gap-1">
                            {getEncryptionIcon(file.encryption_type)}
                            {file.encryption_type.toUpperCase()}
                          </span>
                          <span>{formatFileSize(file.file_size)}</span>
                          <span>Shared: {formatDate(file.shared_at)}</span>
                          <span className={`inline-flex h-6 items-center rounded-full px-3 text-xs font-semibold leading-none ${
                            file.status === 'pending' ? 'bg-yellow-600/20 text-yellow-200' :
                            file.status === 'downloaded' ? 'bg-green-600/20 text-green-200' :
                            file.status === 'deleted_by_recipient' ? 'bg-red-600/20 text-red-200' :
                            file.status === 'revoked_by_owner' ? 'bg-red-600/20 text-red-200' :
                              file.status === 'entanglement_pending' ? 'bg-purple-600/20 text-purple-200' :
                              'bg-blue-600/20 text-blue-200'
                          }`}>
                            {formatStatus(file.status)}
                          </span>
                        </div>

                          {file.entanglement && (
                            <div className="mt-2 text-xs text-white/70 bg-purple-500/10 border border-purple-400/20 rounded-lg px-4 py-2">
                              <div className="flex items-center justify-between">
                                <span>Entangled lock: {describeEntanglement(file.entanglement.status)}</span>
                                <span>Strength: {(file.entanglement.entanglement_strength || 0).toFixed(2)}</span>
                              </div>
                            </div>
                          )}

                          {file.telemetry && file.telemetry.length > 0 && (
                            <div className="mt-2 text-xs text-white/70 bg-blue-500/10 border border-blue-400/20 rounded-lg px-4 py-2">
                              <span>
                                QBER {((file.telemetry[0].error_rate || 0) * 100).toFixed(2)}% · Sifting {((file.telemetry[0].sifting_rate || 0) * 100).toFixed(1)}%
                              </span>
                            </div>
                          )}
                      </div>
                    </div>
                    
                      <div className="flex flex-col sm:flex-row gap-2" style={{ position: 'relative', zIndex: 100 }}>
                        {file.status === 'entanglement_pending' && (
                          <button
                            onClick={() => handleEntanglementConfirm(file.share_id)}
                            className="px-4 py-3 bg-purple-600/20 hover:bg-purple-600/30 rounded-xl transition-all cursor-pointer flex items-center gap-2"
                            title="Confirm entanglement handshake"
                          >
                            <svg className="w-5 h-5 text-purple-300 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12l5 5L20 7" />
                            </svg>
                            <span className="text-purple-200 text-sm font-semibold pointer-events-none">Confirm entanglement</span>
                          </button>
                        )}
                      <button
                        onClick={() => handleSenderDelete(file.share_id, file.original_filename, 'everyone')}
                        className="px-4 py-3 bg-red-600/20 hover:bg-red-600/30 rounded-xl transition-all cursor-pointer flex items-center gap-2"
                        title="Delete for everyone"
                      >
                        <svg className="w-5 h-5 text-red-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        <span className="text-red-300 text-sm font-semibold pointer-events-none">Delete for everyone</span>
                      </button>
                      <button
                        onClick={() => handleSenderDelete(file.share_id, file.original_filename, 'me')}
                        className="px-4 py-3 bg-white/10 hover:bg-white/20 rounded-xl transition-all cursor-pointer flex items-center gap-2"
                        title="Delete for me"
                      >
                        <svg className="w-5 h-5 text-white/60 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        <span className="text-white/70 text-sm font-semibold pointer-events-none">Delete for me</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
                </div>

                {/* Pagination Controls for Sent Files */}
                {totalSentPages > 1 && (
                  <div className="flex items-center justify-center gap-4 mt-6">
                    <button
                      onClick={() => setSentCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={sentCurrentPage === 1}
                      className={`px-4 py-2 rounded-lg transition-all ${
                        sentCurrentPage === 1
                          ? 'bg-white/5 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>

                    <span className="text-white/60">
                      Page {sentCurrentPage} of {totalSentPages}
                    </span>

                    <button
                      onClick={() => setSentCurrentPage(prev => Math.min(totalSentPages, prev + 1))}
                      disabled={sentCurrentPage === totalSentPages}
                      className={`px-4 py-2 rounded-lg transition-all ${
                        sentCurrentPage === totalSentPages
                          ? 'bg-white/5 text-white/30 cursor-not-allowed'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default SharedFiles;
