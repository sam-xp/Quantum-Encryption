// components/Files/ManualDecrypt.jsx
// Manual file decryption component - decrypt .enc files with your own keys

import { useState, useRef } from 'react';
import { filesAPI } from '../../services/api';

export default function ManualDecrypt() {
  const [encryptedFile, setEncryptedFile] = useState(null);
  const [keyFile, setKeyFile] = useState(null);
  const [keyText, setKeyText] = useState('');
  const [keyInputMode, setKeyInputMode] = useState('file'); // 'file' or 'text'
  const [originalFilename, setOriginalFilename] = useState('');
  const [encryptionHint, setEncryptionHint] = useState('auto');
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  
  const encryptedFileRef = useRef(null);
  const keyFileRef = useRef(null);

  const handleEncryptedFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setEncryptedFile(file);
      setError(null);
      // Auto-suggest original filename if .enc
      if (file.name.endsWith('.enc')) {
        setOriginalFilename(file.name.slice(0, -4));
      }
    }
  };

  const handleKeyFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setKeyFile(file);
      setError(null);
    }
  };

  const handleDecrypt = async () => {
    setError(null);
    setSuccess(null);

    // Validation
    if (!encryptedFile) {
      setError('Please select an encrypted file');
      return;
    }

    if (keyInputMode === 'file' && !keyFile) {
      setError('Please select a key file');
      return;
    }

    if (keyInputMode === 'text' && !keyText.trim()) {
      setError('Please enter the decryption key');
      return;
    }

    setIsDecrypting(true);

    try {
      const response = await filesAPI.manualDecrypt(
        encryptedFile,
        keyInputMode === 'file' ? keyFile : null,
        keyInputMode === 'text' ? keyText.trim() : null,
        {
          originalFilename: originalFilename || undefined,
          encryptionHint: encryptionHint
        }
      );

      // Trigger download
      const blob = new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalFilename || encryptedFile.name.replace('.enc', '') || 'decrypted_file';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setSuccess('File decrypted successfully! Download started.');
      
      // Reset form
      setEncryptedFile(null);
      setKeyFile(null);
      setKeyText('');
      setOriginalFilename('');
      if (encryptedFileRef.current) encryptedFileRef.current.value = '';
      if (keyFileRef.current) keyFileRef.current.value = '';

    } catch (err) {
      console.error('Decryption error:', err);
      const errorData = err.response?.data;
      if (errorData instanceof Blob) {
        // Error response might be blob, try to parse
        try {
          const text = await errorData.text();
          const json = JSON.parse(text);
          setError(json.details || json.error || 'Decryption failed');
        } catch {
          setError('Decryption failed. Check your key and try again.');
        }
      } else {
        setError(errorData?.details || errorData?.error || 'Decryption failed');
      }
    } finally {
      setIsDecrypting(false);
    }
  };

  const resetForm = () => {
    setEncryptedFile(null);
    setKeyFile(null);
    setKeyText('');
    setOriginalFilename('');
    setEncryptionHint('auto');
    setError(null);
    setSuccess(null);
    if (encryptedFileRef.current) encryptedFileRef.current.value = '';
    if (keyFileRef.current) keyFileRef.current.value = '';
  };

  return (
    <div className="bg-gray-800 rounded-lg p-6 border border-gray-700">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-semibold text-white flex items-center gap-2">
            Manual Decryption
          </h2>
          <p className="text-gray-400 text-sm mt-1">
            Decrypt .enc files using your exported keys
          </p>
        </div>
        <button
          onClick={resetForm}
          className="text-gray-400 hover:text-white text-sm"
        >
          Reset
        </button>
      </div>

      {/* Info Banner */}
      <div className="bg-blue-900/30 border border-blue-700 rounded-lg p-4 mb-6">
        <h3 className="text-blue-400 font-medium mb-2">Secure Offline Decryption</h3>
        <ul className="text-blue-300 text-sm space-y-1">
          <li>• Keys are processed in-memory only and never stored</li>
          <li>• Supports RSA, QKD, and Entanglement encrypted files</li>
          <li>• Useful for disaster recovery or key verification</li>
        </ul>
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-lg mb-4">
          <strong>Error:</strong> {error}
        </div>
      )}
      {success && (
        <div className="bg-green-900/50 border border-green-700 text-green-300 px-4 py-3 rounded-lg mb-4">
          <strong>Success:</strong> {success}
        </div>
      )}

      {/* Encrypted File Upload */}
      <div className="mb-6">
        <label className="block text-gray-300 mb-2 font-medium">
          Encrypted File (.enc)
        </label>
        <div className="flex items-center gap-4">
          <input
            ref={encryptedFileRef}
            type="file"
            onChange={handleEncryptedFileChange}
            accept=".enc,*"
            className="flex-1 bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 
                       file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 
                       file:bg-purple-600 file:text-white file:cursor-pointer
                       hover:file:bg-purple-700"
          />
        </div>
        {encryptedFile && (
          <p className="text-gray-400 text-sm mt-2">
            Selected: {encryptedFile.name} ({(encryptedFile.size / 1024).toFixed(2)} KB)
          </p>
        )}
      </div>

      {/* Key Input Mode Toggle */}
      <div className="mb-4">
        <label className="block text-gray-300 mb-2 font-medium">
          Decryption Key
        </label>
        <div className="flex gap-2 mb-3">
          <button
            onClick={() => setKeyInputMode('file')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              keyInputMode === 'file'
                ? 'bg-purple-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Upload Key File
          </button>
          <button
            onClick={() => setKeyInputMode('text')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              keyInputMode === 'text'
                ? 'bg-purple-600 text-white'
                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            Paste Key Text
          </button>
        </div>

        {keyInputMode === 'file' ? (
          <div>
            <input
              ref={keyFileRef}
              type="file"
              onChange={handleKeyFileChange}
              accept=".pem,.key,.txt,*"
              className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 
                         file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 
                         file:bg-cyan-600 file:text-white file:cursor-pointer
                         hover:file:bg-cyan-700"
            />
            {keyFile && (
              <p className="text-gray-400 text-sm mt-2">
                Key file: {keyFile.name} ({(keyFile.size / 1024).toFixed(2)} KB)
              </p>
            )}
          </div>
        ) : (
          <textarea
            value={keyText}
            onChange={(e) => setKeyText(e.target.value)}
            placeholder="Paste your RSA private key (PEM) or QKD/Entanglement key (base64)..."
            rows={6}
            className="w-full bg-gray-700 text-white rounded-lg px-4 py-3 border border-gray-600 
                       placeholder-gray-500 font-mono text-sm resize-y"
          />
        )}
      </div>

      {/* Advanced Options */}
      <details className="mb-6">
        <summary className="text-gray-400 cursor-pointer hover:text-gray-200 text-sm">
          Advanced Options
        </summary>
        <div className="mt-4 space-y-4 pl-4 border-l-2 border-gray-700">
          <div>
            <label className="block text-gray-400 mb-1 text-sm">
              Output Filename (optional)
            </label>
            <input
              type="text"
              value={originalFilename}
              onChange={(e) => setOriginalFilename(e.target.value)}
              placeholder="decrypted_file.txt"
              className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 
                         placeholder-gray-500 text-sm"
            />
          </div>
          <div>
            <label className="block text-gray-400 mb-1 text-sm">
              Encryption Format Hint
            </label>
            <select
              value={encryptionHint}
              onChange={(e) => setEncryptionHint(e.target.value)}
              className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 text-sm"
            >
              <option value="auto">Auto-detect (recommended)</option>
              <option value="rsa">RSA Hybrid (RSA + AES)</option>
              <option value="qkd">QKD / Quantum Key</option>
              <option value="aes-gcm">AES-256-GCM</option>
              <option value="aes-cbc">AES-256-CBC (Legacy)</option>
            </select>
          </div>
        </div>
      </details>

      {/* Decrypt Button */}
      <button
        onClick={handleDecrypt}
        disabled={isDecrypting || !encryptedFile || (keyInputMode === 'file' ? !keyFile : !keyText.trim())}
        className={`w-full py-3 rounded-lg font-semibold text-white transition-all ${
          isDecrypting || !encryptedFile || (keyInputMode === 'file' ? !keyFile : !keyText.trim())
            ? 'bg-gray-600 cursor-not-allowed'
            : 'bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-700 hover:to-cyan-700'
        }`}
      >
        {isDecrypting ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            Decrypting...
          </span>
        ) : (
          'Decrypt File'
        )}
      </button>

      {/* Help Text */}
      <div className="mt-6 text-gray-500 text-xs">
        <p className="mb-2"><strong>Supported Key Types:</strong></p>
        <ul className="space-y-1 ml-4">
          <li>• <span className="text-gray-400">RSA Private Key:</span> PEM format (-----BEGIN RSA PRIVATE KEY-----)</li>
          <li>• <span className="text-gray-400">QKD Key:</span> Base64 encoded 32+ byte key</li>
          <li>• <span className="text-gray-400">Entanglement Key:</span> Base64 encoded shared secret</li>
        </ul>
      </div>
    </div>
  );
}
