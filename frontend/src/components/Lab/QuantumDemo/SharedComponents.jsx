// SharedComponents.jsx
// Reusable UI components for the quantum demo windows

import React, { useState } from 'react';

// Qubit visualization
export const QubitDisplay = ({ bit, basis, status = 'normal', size = 'md' }) => {
  const basisSymbol = basis === 0 ? '+' : '×';
  const stateSymbol = basis === 0 
    ? (bit === 0 ? '↔' : '↕') 
    : (bit === 0 ? '↗' : '↘');

  // Dirac notation determination
  let diracNotation = '';
  if (basis === 0) { // Rectilinear +
      diracNotation = bit === 0 ? '|0⟩' : '|1⟩'; // |0⟩ = ->, |1⟩ = ^ (convention varies, using simple mapping)
  } else { // Diagonal x
      diracNotation = bit === 0 ? '|+⟩' : '|-⟩'; 
  }
  
  const sizeClasses = {
    sm: 'w-8 h-10 text-sm',
    md: 'w-12 h-14 text-lg',
    lg: 'w-16 h-18 text-xl'
  };
  
  const statusClasses = {
    normal: 'border-white/20 bg-black/30',
    sent: 'border-blue-400 bg-blue-900/30 shadow-[0_0_10px_rgba(96,165,250,0.3)]',
    intercepted: 'border-red-400 bg-red-900/30 shadow-[0_0_10px_rgba(248,113,113,0.3)]',
    measured: 'border-green-400 bg-green-900/30 shadow-[0_0_10px_rgba(74,222,128,0.3)]',
    error: 'border-yellow-400 bg-yellow-900/30 shadow-[0_0_10px_rgba(250,204,21,0.3)]',
    matched: 'border-purple-400 bg-purple-900/30 shadow-[0_0_10px_rgba(192,132,252,0.3)]'
  };
  
  return (
    <div className={`relative inline-flex flex-col items-center justify-center rounded-lg border-2 transition-all group cursor-help ${sizeClasses[size]} ${statusClasses[status]}`}>
      <span className="font-bold filter drop-shadow-[0_0_2px_currentColor]">{stateSymbol}</span>
      <span className="text-[10px] text-white/50 font-mono mt-1">{basisSymbol}</span>
      
      {/* Tooltip on Hover */}
      <div className="absolute opacity-0 group-hover:opacity-100 bottom-full mb-2 bg-gray-900 text-white text-xs p-2 rounded border border-white/20 whitespace-nowrap z-50 pointer-events-none transition-opacity">
          <div className="font-bold flex items-center justify-center gap-2">
             <span className="text-lg font-serif italic">{diracNotation}</span>
             <span className="text-[10px] opacity-70">Quantum State</span>
          </div>
          <div className="text-[9px] opacity-60 mt-1">
             Bit: {bit} | Basis: {basis === 0 ? 'Rectilinear (+)' : 'Diagonal (×)'}
          </div>
      </div>
    </div>
  );
};


export const EncryptionVisualizer = ({ message, keyBits, mode = 'encrypt' }) => {
    // A visual representation of the XOR process
    // mode: 'encrypt' or 'decrypt'
    if (!message || !keyBits || keyBits.length === 0) return null;
    
    // Simulate a short binary segment
    const binaryMessage = "01001000"; // 'H'
    const binaryKey = keyBits.slice(0, 8).join('');
    const binaryResult = binaryMessage.split('').map((b, i) => b ^ (keyBits[i] || 0)).join('');
    
    return (
        <div className="bg-black/50 p-4 rounded-lg border border-purple-500/30 font-mono text-xs my-4">
             <div className="flex justify-between items-center text-purple-300 mb-2">
                 <span className="font-bold uppercase tracking-widest">{mode === 'encrypt' ? 'Quantum One-Time Pad Encryption' : 'Decryption Process'}</span>
                 <span className="bg-purple-900/40 px-2 py-0.5 rounded text-[10px]">AES-GCM Simulation</span>
             </div>
             
             <div className="grid grid-cols-[80px_1fr] gap-2 items-center">
                 <div className="text-right opacity-60">Message:</div>
                 <div className="tracking-[0.3em] text-white overflow-hidden text-ellipsis whitespace-nowrap">
                     {binaryMessage}... <span className="text-[10px] opacity-40">({message.substring(0, 8)}...)</span>
                 </div>
                 
                 <div className="text-right text-blue-400 font-bold">Key (XOR):</div>
                 <div className="tracking-[0.3em] text-blue-400 overflow-hidden text-ellipsis whitespace-nowrap">
                     {binaryKey}...
                 </div>
                 
                 <div className="col-span-2 h-px bg-white/20 my-1"></div>
                 
                 <div className="text-right text-purple-400 font-bold">{mode === 'encrypt' ? 'Ciphertext' : 'Plaintext'}:</div>
                 <div className="tracking-[0.3em] text-purple-400 font-bold animate-pulse">
                     {binaryResult}...
                 </div>
             </div>
             
             <div className="mt-3 text-[10px] text-center opacity-50">
                {mode === 'encrypt' 
                    ? "Bitwise XOR combines message with the unbreakable quantum key."
                    : "The same key removes the encryption, restoring the original message."}
             </div>
        </div>
    );
};

// Step progress indicator
export const StepProgress = ({ current, steps }) => (
  <div className="flex items-center justify-center gap-1">
    {steps.map((step, i) => (
      <React.Fragment key={i}>
        <div className={`flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium transition-all ${
          i < current ? 'bg-green-500/30 text-green-300' :
          i === current ? 'bg-purple-500/30 text-purple-300 animate-pulse' :
          'bg-white/10 text-white/40'
        }`}>
          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${
            i < current ? 'bg-green-500 text-white' :
            i === current ? 'bg-purple-500 text-white' :
            'bg-white/20 text-white/40'
          }`}>
            {i < current ? String.fromCharCode(10003) : i + 1}
          </span>
          <span className="hidden sm:inline">{step}</span>
        </div>
        {i < steps.length - 1 && (
          <div className={`w-8 h-0.5 ${i < current ? 'bg-green-500' : 'bg-white/20'}`} />
        )}
      </React.Fragment>
    ))}
  </div>
);

// Data box
export const DataBox = ({ label, value, type = 'default', className = '' }) => {
  const typeStyles = {
    default: 'bg-black/40 border-white/10',
    secure: 'bg-green-900/30 border-green-400/30',
    danger: 'bg-red-900/30 border-red-400/30',
    warning: 'bg-yellow-900/30 border-yellow-400/30',
    info: 'bg-blue-900/30 border-blue-400/30',
    purple: 'bg-purple-900/30 border-purple-400/30'
  };
  
  return (
    <div className={`rounded-lg border p-3 ${typeStyles[type]} ${className}`}>
      <div className="text-xs text-white/50 mb-1">{label}</div>
      <div className="font-mono text-sm break-all text-white">{value || '—'}</div>
    </div>
  );
};

// Participant badge
export const ParticipantBadge = ({ role, participant, isYou = false, optional = false }) => {
  const roleStyles = {
    alice: { bg: 'bg-blue-500/20', border: 'border-blue-400/30', text: 'text-blue-300', icon: '👩‍💻' },
    bob: { bg: 'bg-green-500/20', border: 'border-green-400/30', text: 'text-green-300', icon: '👨‍💻' },
    eve: { bg: 'bg-red-500/20', border: 'border-red-400/30', text: 'text-red-300', icon: '🕵️' }
  };
  
  const style = roleStyles[role] || roleStyles.alice;
  
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${style.bg} ${style.border} ${!participant && optional ? 'opacity-50' : ''}`}>
      <span className="text-xl">{style.icon}</span>
      <div>
        <div className={`font-medium ${style.text} capitalize`}>
          {role}
          {isYou && <span className="ml-1 text-xs opacity-70">(You)</span>}
          {optional && !participant && <span className="ml-1 text-xs opacity-50">(Optional)</span>}
        </div>
        <div className="text-xs text-white/50">
          {participant ? participant.username : (optional ? 'Not joined' : 'Waiting...')}
        </div>
      </div>
      {participant && (
        <span className="ml-auto w-2 h-2 rounded-full bg-green-500 animate-pulse" />
      )}
    </div>
  );
};

// QBER Meter
export const QBERMeter = ({ qber = 0, threshold = 0.11 }) => {
  const percentage = Math.min(qber * 100, 30);
  const isSecure = qber < threshold;
  
  return (
    <div className="bg-black/40 rounded-lg p-4 border border-white/10">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm text-white/70">Quantum Bit Error Rate (QBER)</span>
        <span className={`text-lg font-bold ${isSecure ? 'text-green-400' : 'text-red-400'}`}>
          {(qber * 100).toFixed(2)}%
        </span>
      </div>
      <div className="relative h-4 bg-gray-800 rounded-full overflow-hidden">
        {/* Threshold marker */}
        <div 
          className="absolute top-0 bottom-0 w-1 bg-yellow-400 z-10"
          style={{ left: `${(threshold * 100 / 30) * 100}%` }}
        />
        {/* Value bar */}
        <div 
          className={`h-full transition-all duration-1000 ${isSecure ? 'bg-gradient-to-r from-green-600 to-green-400' : 'bg-gradient-to-r from-red-600 to-red-400'}`}
          style={{ width: `${(percentage / 30) * 100}%` }}
        />
      </div>
      <div className="flex justify-between text-xs mt-2">
        <span className="text-green-400">0% (Perfect)</span>
        <span className="text-yellow-400">↑ 11% Threshold</span>
        <span className="text-red-400">30%+ (Compromised)</span>
      </div>
    </div>
  );
};

// Session code display
export const SessionCodeDisplay = ({ code, onCopy }) => (
  <div className="bg-gradient-to-r from-purple-900/50 to-blue-900/50 rounded-xl p-6 border border-purple-400/30 text-center">
    <div className="text-sm text-white/70 mb-2">Share this code with other participants:</div>
    <div className="flex items-center justify-center gap-3">
      <span className="text-3xl font-mono font-bold text-white tracking-wider">{code}</span>
      <button
        onClick={onCopy}
        className="px-3 py-2 bg-white/10 rounded-lg hover:bg-white/20 transition-colors"
        title="Copy code"
      >
        Copy
      </button>
    </div>
  </div>
);

// Status indicator
export const StatusBadge = ({ status }) => {
  const statusStyles = {
    disconnected: { bg: 'bg-gray-500/30', text: 'text-gray-300', label: 'Disconnected' },
    waiting: { bg: 'bg-yellow-500/30', text: 'text-yellow-300', label: 'Waiting for Participants' },
    ready: { bg: 'bg-blue-500/30', text: 'text-blue-300', label: 'Ready to Start' },
    active: { bg: 'bg-purple-500/30', text: 'text-purple-300', label: 'Demo Running' },
    completed: { bg: 'bg-green-500/30', text: 'text-green-300', label: 'Completed' }
  };
  
  const style = statusStyles[status] || statusStyles.disconnected;
  
  return (
    <span className={`px-3 py-1 rounded-full text-sm font-medium ${style.bg} ${style.text}`}>
      {style.label}
    </span>
  );
};

// Loading spinner
export const LoadingSpinner = ({ text = 'Loading...' }) => (
  <div className="flex flex-col items-center justify-center py-8">
    <div className="w-12 h-12 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin" />
    <p className="mt-4 text-white/70">{text}</p>
  </div>
);

// Error display
export const ErrorBox = ({ error, onDismiss }) => (
  <div className="bg-red-900/50 border border-red-400/30 rounded-xl p-4 flex items-center gap-3">
    <span className="text-2xl font-bold text-red-400">!</span>
    <p className="flex-1 text-red-200">{error}</p>
    {onDismiss && (
      <button onClick={onDismiss} className="text-red-300 hover:text-white">x</button>
    )}
  </div>
);

// Channel visualization with micro-animations and process explanation
export const ChannelVisualization = ({ qubits = [], showEve = true, eveActive = false, phase = 'setup' }) => (
  <div className="bg-black/40 rounded-xl p-6 border border-white/10 overflow-hidden relative transition-all duration-500">
    <div className="flex items-center justify-between mb-8 relative z-10">
      <div className="text-xs text-white/50 uppercase tracking-widest flex items-center gap-2">
         Queue: {qubits.length > 0 ? `${qubits.length} Qubits` : 'Empty'}
      </div>
      <div className={`text-[10px] px-2 py-0.5 rounded-full border ${
          phase === 'interception' ? 'bg-red-500/20 border-red-500/50 text-red-200' : 
          phase === 'transmission' ? 'bg-blue-500/20 border-blue-500/50 text-blue-200' :
          'bg-white/5 border-white/10 text-white/40'
      }`}>
        {phase.toUpperCase()}
      </div>
    </div>
    
    <div className="flex items-center justify-between relative z-10">
      <div className="text-center z-20 group">
        <div className={`text-4xl transition-transform duration-300 ${phase === 'transmission' ? 'scale-110' : ''}`}>👩‍💻</div>
        <div className="text-xs text-blue-300 mt-2 font-bold">Alice</div>
      </div>
      
      <div className="flex-1 mx-8 relative h-16 flex items-center justify-center">
        {/* Process Flow Diagram / Explanation - Only visible when NOT transmitting to reduce clutter */}
        {phase !== 'transmission' && phase !== 'interception' && (
           <div className="absolute -top-10 w-full flex justify-between text-[9px] text-white/30 font-mono">
              <span>Generate Key</span>
              <span>Verify Security</span>
              <span>Use Key</span>
           </div>
        )}

        {/* Optical Fiber Line */}
        <div className="absolute w-full h-1 bg-gray-800 rounded-full overflow-hidden">
            <div className={`h-full w-full transition-all duration-1000 ${
                phase === 'interception' ? 'bg-gradient-to-r from-blue-900 via-red-500 to-green-900 opacity-50' :
                phase === 'transmission' ? 'bg-gradient-to-r from-blue-500 via-purple-500 to-green-500 opacity-80' :
                'bg-gray-700'
            }`}></div>
        </div>

        {/* LIVE QUBIT STREAM VISUALIZATION */}
        {(phase === 'transmission' || phase === 'interception') && (
           <div className="absolute w-full h-full flex items-center overflow-hidden">
                {/* Simulated stream of photons */}
                {[...Array(10)].map((_, i) => {
                    const randomRotation = [0, 90, 45, 135][i % 4]; // Simulate different polarizations
                    return (
                        <div key={i} className="absolute flex flex-col items-center justify-center"
                            style={{
                                left: '-20px',
                                top: '50%',
                                marginTop: '-12px',
                                animation: `travel 3s infinite linear ${i * 0.3}s`
                            }}>
                        
                        {/* Photon Core */}
                        <div className={`w-4 h-4 rounded-full blur-[2px] transition-colors flex items-center justify-center ${
                            eveActive ? 'bg-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.8)]' : 'bg-cyan-400/50 shadow-[0_0_15px_rgba(34,211,238,0.8)]'
                        }`}>
                            {/* Polarization Vector (Arrow) */}
                            <div className={`w-0.5 h-6 transition-colors ${eveActive ? 'bg-white' : 'bg-cyan-100'}`} 
                                style={{ transform: `rotate(${randomRotation}deg)` }}></div>
                        </div>
                        
                        {/* Label */}
                        <div className="text-[9px] font-mono text-white mt-1 opacity-60">
                            {randomRotation}°
                        </div>
                        </div>
                    );
                })}
           </div>
        )}
        
        {/* Eve in the middle */}
        {showEve && (
          <div className={`absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center transition-all duration-500 z-30 ${eveActive ? 'scale-125 opacity-100' : 'scale-100 opacity-40 grayscale'}`}>
            <div className="relative">
                <span className="text-3xl filter drop-shadow-lg block bg-black rounded-full p-1 border border-white/10">🕵️</span>
                {eveActive && (
                    <span className="absolute -top-1 -right-1 flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                    </span>
                )}
            </div>
            {eveActive && <div className="text-[9px] text-red-500 font-bold bg-black/80 px-1 rounded mt-1">INTERCEPTING</div>}
          </div>
        )}
      </div>
      
      <div className="text-center z-20 group">
        <div className={`text-4xl transition-transform duration-300 ${phase === 'measurement' ? 'scale-110' : ''}`}>👨‍💻</div>
        <div className="text-xs text-green-300 mt-2 font-bold">Bob</div>
      </div>
    </div>
    
    <style jsx>{`
      @keyframes travel {
        0% { left: 0%; opacity: 0; transform: scale(0.5); }
        10% { opacity: 1; transform: scale(1); }
        90% { opacity: 1; transform: scale(1); }
        100% { left: 100%; opacity: 0; transform: scale(0.5); }
      }
    `}</style>
  </div>
);

export const TimelinePane = ({ events = [], role = 'observer' }) => {
  // Defensive: ensure events is an array
  const safeEvents = Array.isArray(events) ? events : (events?.actions || []);
  const [minimized, setMinimized] = useState(false);
  
  if (!safeEvents || safeEvents.length === 0) return null;
  
  if (minimized) {
      return (
          <button 
             onClick={() => setMinimized(false)}
             className="fixed bottom-4 right-4 bg-black/80 border border-white/20 text-white/70 p-2 rounded-full shadow-lg hover:bg-white/10 transition-all z-50 text-xs gap-2 flex items-center pr-4"
          >
             <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse ml-1"></span>
             <span>Activity Log ({safeEvents.length})</span>
          </button>
      );
  }

  return (
    <div className="fixed bottom-4 right-4 w-80 bg-black/90 border border-white/10 rounded-xl p-0 shadow-2xl z-50 backdrop-blur-md overflow-hidden flex flex-col max-h-80 box-border transition-all">
      <div className="p-3 border-b border-white/10 bg-white/5 flex justify-between items-center cursor-pointer" onClick={() => setMinimized(true)}>
        <h4 className="text-xs font-bold text-white/70 uppercase tracking-wider">Live Activity</h4>
        <div className="flex gap-2 items-center">
             <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
             <span className="text-white/30 text-xs hover:text-white">_</span>
        </div>
      </div>
      <div className="overflow-y-auto p-2 space-y-1 flex-1 custom-scrollbar">
        {safeEvents.slice(0, 20).map((e, i) => (
          <div key={e.id || i} className="flex gap-3 items-start text-xs p-2 rounded hover:bg-white/5 transition-colors border-l-2 border-transparent hover:border-blue-500">
             <div className="mt-0.5 text-lg font-bold">
               {e.role === 'alice' ? <span className="text-blue-300">A</span> : e.role === 'bob' ? <span className="text-green-300">B</span> : e.role === 'eve' ? <span className="text-red-300">E</span> : <span className="text-gray-400">S</span>}
             </div>
             <div className="flex-1 min-w-0">
               <div className="text-white/90 font-medium truncate">
                 {e.action ? e.action.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase()) : 'System Event'}
               </div>
               {/* Mask message content for Eve or general observers */}
               {e.data && e.data.message && (
                   <div className="text-white/40 text-[10px] truncate">
                       {role === 'eve' ? '"[ENCRYPTED CONTENT HIDDEN]"' : `"${e.data.message}"`}
                   </div>
               )}
               <div className="text-white/30 text-[10px] mt-0.5 font-mono">
                 {e.timestamp ? new Date(e.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', second:'2-digit'}) : ''}
               </div>
             </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const QubitComparisonTable = ({ aliceBits, aliceBases, bobBases, bobMeasurements, isDecoy }) => {
    if (!aliceBits || !bobMeasurements) return null;
    
    return (
        <div className="overflow-x-auto max-h-96 overflow-y-auto relative border border-white/10 rounded">
            <table className="w-full text-xs border-collapse">
                <thead className="sticky top-0 bg-gray-900 z-10 shadow-lg shadow-black/50">
                    <tr className="text-white/50 border-b border-white/10">
                        <th className="p-2 text-left bg-gray-900">Step</th>
                        <th className="p-2 text-center text-blue-300 bg-gray-900">Alice's Bit</th>
                        <th className="p-2 text-center text-blue-300">Alice's Basis</th>
                        <th className="p-2 text-center text-white/30">→</th>
                        <th className="p-2 text-center text-green-300">Bob's Basis</th>
                        <th className="p-2 text-center text-green-300">Measured</th>
                        <th className="p-2 text-center">Result</th>
                    </tr>
                </thead>
                <tbody>
                    {aliceBits.map((bit, i) => {
                        const basisMatch = aliceBases[i] === bobBases[i];
                        const bitMatch = bit === bobMeasurements[i];
                        const isDecoyBit = isDecoy && isDecoy[i];
                        
                        return (
                            <tr key={i} className={`border-b border-white/5 transition-colors ${
                                isDecoyBit ? 'bg-yellow-600/30 hover:bg-yellow-600/40 border-yellow-500/30' : 
                                basisMatch ? 'bg-green-900/10 hover:bg-green-900/20' : 
                                'hover:bg-white/5'
                            }`}>
                                <td className="p-2 font-mono text-white/30">
                                    #{i+1}
                                    {isDecoyBit && <span className="ml-1 text-[9px] bg-yellow-500/30 text-yellow-100 px-1.5 py-0.5 rounded border border-yellow-500/40 font-bold">DECOY</span>}
                                </td>
                                <td className="p-2 text-center font-mono font-bold text-white">{bit}</td>
                                <td className="p-2 text-center">
                                    <span className={`px-2 py-1 rounded font-medium ${(aliceBases[i] === '+' || aliceBases[i] === 0) ? 'bg-blue-500/30 text-blue-200' : 'bg-purple-500/30 text-purple-200'}`}>
                                        {(aliceBases[i] === '+' || aliceBases[i] === 0) ? '+' : '×'}
                                    </span>
                                </td>
                                <td className="p-2 text-center text-white/50 font-bold">→</td>
                                <td className="p-2 text-center">
                                    <span className={`px-2 py-1 rounded font-medium ${(bobBases[i] === '+' || bobBases[i] === 0) ? 'bg-blue-500/30 text-blue-200' : 'bg-purple-500/30 text-purple-200'}`}>
                                        {(bobBases[i] === '+' || bobBases[i] === 0) ? '+' : '×'}
                                    </span>
                                </td>
                                <td className="p-2 text-center font-mono font-bold text-white">{bobMeasurements[i]}</td>
                                <td className="p-2 text-center">
                                    {!basisMatch ? (
                                        <span className="text-white/30 italic">Discarded</span>
                                    ) : isDecoyBit ? (
                                        bitMatch ? 
                                            <span className="text-yellow-200 font-bold italic text-[11px] whitespace-nowrap bg-yellow-700/50 px-2 py-1 rounded border border-yellow-500/50">Verified (Decoy)</span> :
                                            <span className="text-red-300 border border-red-500/40 px-2 py-1 rounded bg-red-900/30 text-[11px] font-bold">DETECTED</span>
                                    ) : (
                                        bitMatch ? 
                                            <span className="text-green-300 font-bold whitespace-nowrap">MATCH (Key)</span> : 
                                            <span className="text-red-300 border border-red-500/40 px-2 py-1 rounded bg-red-900/30 font-bold">ERROR</span>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            <div className="mt-2 text-[11px] text-white/50 text-center italic sticky bottom-0 bg-gray-900/95 py-2 border-t border-white/20 z-20">
                * <span className="text-yellow-200 font-bold bg-yellow-900/30 px-1 rounded">Decoy bits (yellow)</span> check for eavesdropping. <span className="text-green-300 font-bold">Matching signals (green)</span> form the key.
            </div>
        </div>
    );
};
