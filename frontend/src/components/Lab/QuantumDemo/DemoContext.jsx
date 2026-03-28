// DemoContext.jsx
// Shared state and WebSocket connection for the multi-window quantum demo

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { quantumAPI } from '../../../services/api';
import { filesAPI } from '../../../services/api';
import socketService from '../../../services/socket';

const DemoContext = createContext(null);

export const useDemoContext = () => {
  const context = useContext(DemoContext);
  if (!context) {
    throw new Error('useDemoContext must be used within a DemoProvider');
  }
  return context;
};

export const DemoProvider = ({ children, role: initialRole }) => {
  // Session state
  const [sessionId, setSessionId] = useState(null);
  const [sessionCode, setSessionCode] = useState('');
  const [role, setRole] = useState(initialRole || null);
  const [status, setStatus] = useState('disconnected'); // disconnected, waiting, ready, active, completed
  const [isHost, setIsHost] = useState(false);
  
  // Participants
  const [participants, setParticipants] = useState({
    alice: null,
    bob: null,
    eve: null
  });
  
  // Demo data
  const [message, setMessage] = useState('');
  const [interceptionRate, setInterceptionRate] = useState(50);
  const [keyLength, setKeyLength] = useState(256);
  const [useDecoyStates, setUseDecoyStates] = useState(false);
  const [privacyAmplification, setPrivacyAmplification] = useState(false);
  
  // Simulation results - updated in real-time via WebSocket
  const [currentStep, setCurrentStep] = useState(0);
  const [qubits, setQubits] = useState([]);
  const [quantumKey, setQuantumKey] = useState(null);
  const [encryptedMessage, setEncryptedMessage] = useState(null);
  const [decryptedMessage, setDecryptedMessage] = useState(null);
  const [qber, setQber] = useState(null);
  const [eveDetected, setEveDetected] = useState(null);
  const [isSecure, setIsSecure] = useState(null);
  const [eveStats, setEveStats] = useState(null);
  const [result, setResult] = useState(null);
  const [sessionLog, setSessionLog] = useState([]);
  const [interactiveRun, setInteractiveRun] = useState(true);
  const [pendingResult, setPendingResult] = useState(null);
  const [requiredActions, setRequiredActions] = useState([]);
  const [completedActions, setCompletedActions] = useState({});
  
  // Error handling
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  
  // Timeline state for step-by-step demo visualization
  const [demoMode, setDemoMode] = useState(false);
  const [timeline, setTimeline] = useState(null);
  const [timelinePosition, setTimelinePosition] = useState(0);
  const [timelinePaused, setTimelinePaused] = useState(true);
  const [currentEvent, setCurrentEvent] = useState(null);
  const [autoPlayInterval, setAutoPlayInterval] = useState(null);
  const [maxAllowedStep, setMaxAllowedStep] = useState(null);
  const [demoPhase, setDemoPhase] = useState('setup');

  const computeInteractiveStep = useCallback((payload, roleName) => {
    if (!payload) return 0;
    if (payload.status === 'completed') return 5;
    const completed = payload.completed_actions || {};
    const hasPrepare = !!completed.prepare_qubits;
    const hasEncrypt = !!completed.encrypt_message || !!completed.share_message;
    const hasTransmit = !!completed.transmit_qubits;
    const hasMeasure = !!completed.bob_measure;
    const hasReveal = !!completed.reveal_bases;
    const hasIntercept = !!completed.eve_intercept;

    if (roleName === 'bob') {
      if (payload.status === 'completed') return 5;
      if (hasReveal) return 4;
      if (hasMeasure) return 3;
      if (hasTransmit) return 2;
      if (payload.status === 'active') return 1;
      return 0;
    }

    if (roleName === 'eve') {
      if (payload.status === 'completed') return 5;
      if (hasReveal) return 5;
      if (hasMeasure) return 4;
      if (hasIntercept) return 3;
      if (hasTransmit) return 2;
      if (payload.status === 'active') return 1;
      return 0;
    }

    // Default: Alice
    if (hasReveal || payload.status === 'completed') return 5;
    if (hasTransmit) return 4;
    if (hasEncrypt) return 3;
    if (hasPrepare) return 2;
    if (payload.status === 'active') return 1;
    return 0;
  }, []);

  const computeInteractivePhase = useCallback((payload) => {
    if (!payload) return 'setup';
    if (payload.status === 'completed') return 'completed';
    const completed = payload.completed_actions || {};
    const hasPrepare = !!completed.prepare_qubits;
    const hasEncrypt = !!completed.encrypt_message || !!completed.share_message;
    const hasTransmit = !!completed.transmit_qubits;
    const hasMeasure = !!completed.bob_measure;
    const hasReveal = !!completed.reveal_bases;
    const hasIntercept = !!completed.eve_intercept;

    if (!hasPrepare) return 'setup';
    if (hasPrepare && !hasEncrypt) return 'preparation';
    if (hasEncrypt && !hasTransmit) return 'encryption';
    if (hasTransmit && !hasMeasure) return hasIntercept ? 'interception' : 'transmission';
    if (hasMeasure && !hasReveal) return 'measurement';
    if (hasReveal) return 'verification';
    return 'setup';
  }, []);


  // Global error capture to surface extension/runtime messaging issues
  useEffect(() => {
    const onUnhandledRejection = (evt) => {
      try {
        console.warn('Global unhandledrejection captured:', evt);
        const reason = evt.reason && (evt.reason.message || JSON.stringify(evt.reason));
        if (reason && reason.includes && (reason.includes('asynchronous response') || reason.includes('runtime.lastError'))) {
          setError('A browser extension interfered with messaging (runtime.lastError). Try disabling extensions or open in Incognito.');
        }
      } catch (e) {
        console.warn('Error while processing unhandledrejection', e);
      }
    };

    const onError = (evt) => {
      try {
        console.warn('Global error captured:', evt.message, evt.filename, evt.lineno);
        if (evt.message && evt.message.includes && evt.message.includes('asynchronous response')) {
          setError('A browser extension interfered with messaging (runtime.lastError). Try disabling extensions or open in Incognito.');
        }
      } catch (e) {
        // ignore
      }
    };

    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('error', onError);
    };
  }, []);
  
  // WebSocket connected
  const socketInitialized = useRef(false);
  
  // Use refs for state that handlers need - prevents handler re-registration
  const stateRef = useRef({
    setResult,
    setQber,
    setEveDetected,
    setIsSecure,
    setEveStats,
    setCurrentStep,
    setStatus,
    setParticipants,
    setQubits,
    setInterceptionRate,
    fetchSessionStatus: null,
    requiredActions: [],
    pendingResult: null
  });
  
  // Keep ref updated with latest functions
  useEffect(() => {
    stateRef.current.setResult = setResult;
    stateRef.current.setQber = setQber;
    stateRef.current.setEveDetected = setEveDetected;
    stateRef.current.setIsSecure = setIsSecure;
    stateRef.current.setEveStats = setEveStats;
    stateRef.current.setCurrentStep = setCurrentStep;
    stateRef.current.setStatus = setStatus;
    stateRef.current.setParticipants = setParticipants;
    stateRef.current.setQubits = setQubits;
    stateRef.current.setInterceptionRate = setInterceptionRate;
    stateRef.current.requiredActions = requiredActions;
    stateRef.current.pendingResult = pendingResult;
  });
  
  // Fetch session status from backend (defined early for use in effects)
  const fetchSessionStatus = useCallback(async () => {
    if (!sessionId) return null;
    
    try {
      const { data } = await quantumAPI.getEveDemoStatus(sessionId);
      console.log('[Session] Status fetched:', data);
      
      if (data.participants) {
        setParticipants(data.participants);
      }
      if (data.status) {
        setStatus(data.status);
      }
      if (data.demo_state) {
        // Authoritative backend state
        const ds = data.demo_state;
        if (Array.isArray(ds.required_actions)) setRequiredActions(ds.required_actions);
        if (ds.completed_actions && typeof ds.completed_actions === 'object') {
          const next = {};
          Object.keys(ds.completed_actions).forEach((k) => { next[k] = true; });
          setCompletedActions(next);
        }
        // Sync message from demo_state (this is the authoritative source)
        if (ds.message) {
          setMessage(ds.message);
          setDecryptedMessage(ds.message);
        }
        if (interactiveRun) {
          const step = computeInteractiveStep(ds, role);
          if (typeof step === 'number') setCurrentStep(step);
          const phase = computeInteractivePhase(ds);
          setDemoPhase(phase);
        } else if (typeof ds.current_step === 'number') {
          setCurrentStep(ds.current_step);
        }
        // Result might be in ds.result OR data.result
        const r = ds.result || data.result;
        if ((ds.status === 'completed' || data.status === 'completed') && r) {
          console.log('[Session] Setting result from status fetch:', r);
          setResult(r);
          setQber(r.qber);
          setEveDetected(r.eve_detected);
          setIsSecure(r.secure);
          if (r.eve_stats) setEveStats(r.eve_stats);
        }
      }
      if (data.session && data.session.log) {
        const logData = data.session.log;
        if (Array.isArray(logData)) {
          setSessionLog(logData);
        } else if (logData && Array.isArray(logData.actions)) {
          // Backend stores chronologically, we want newest first for the feed
          setSessionLog([...logData.actions].reverse());
        }
      }
      // If backend returned session log, apply shared message or recent actions
      try {
        const sessionObj = data.session;
        if (sessionObj && sessionObj.log && Array.isArray(sessionObj.log.actions)) {
          const actions = sessionObj.log.actions;
          // Find last shared message
          for (let i = actions.length - 1; i >= 0; i--) {
            const a = actions[i];
            if (a.action === 'share_message' && a.data && a.data.message) {
              setMessage(a.data.message);
              break;
            }
          }
        }
      } catch (e) {
        console.warn('Failed to parse session log for actions', e);
      }
      return data;
    } catch (err) {
      console.error('Failed to fetch session status:', err);
      return null;
    }
  }, [sessionId, interactiveRun, computeInteractiveStep, role]);
  
  // Update ref with latest fetchSessionStatus
  useEffect(() => {
    stateRef.current.fetchSessionStatus = fetchSessionStatus;
  }, [fetchSessionStatus]);
  
  // Apply authoritative demo_state payload received via WebSocket
  const handleDemoState = useCallback((payload) => {
    console.log('🧭 eve_demo_state received:', payload);
    console.log('🧭 Result data:', payload?.result);
    if (!payload) return;
    if (payload.status) setStatus(payload.status);
    if (Array.isArray(payload.required_actions)) setRequiredActions(payload.required_actions);
    if (payload.completed_actions && typeof payload.completed_actions === 'object') {
      const next = {};
      Object.keys(payload.completed_actions).forEach((k) => { next[k] = true; });
      setCompletedActions(next);
    }
    if (typeof payload.message === 'string') {
      setMessage(payload.message);
      // Also set decryptedMessage for display purposes (Bob may have missed the original action event)
      if (payload.message) {
        setDecryptedMessage(payload.message);
        // Generate encrypted preview if it's a text message
        if (!payload.message.startsWith('[FILE]:')) {
          try {
            const encoded = btoa(unescape(encodeURIComponent(payload.message)));
            setEncryptedMessage(encoded.slice(0, 64) + (encoded.length > 64 ? '…' : ''));
          } catch (e) { /* ignore */ }
        }
      }
    }
    if (interactiveRun) {
      const step = computeInteractiveStep(payload, role);
      if (typeof step === 'number') setCurrentStep(step);
      const phase = computeInteractivePhase(payload);
      setDemoPhase(phase);
    } else if (typeof payload.current_step === 'number') {
      setCurrentStep(payload.current_step);
    }
    if (payload.status === 'completed' && payload.result) {
      console.log('[Session] Setting result from eve_demo_state:', payload.result);
      const r = payload.result;
      setResult(r);
      setQber(r.qber);
      setEveDetected(r.eve_detected);
      setIsSecure(r.secure);
      if (r.eve_stats) setEveStats(r.eve_stats);
    }
  }, [interactiveRun, computeInteractiveStep, role]);

  // Create STABLE event handlers that use refs (never need to re-register)
  const handleDemoResult = useCallback((data) => {
    console.log('[Demo] Result received:', data);
    console.log('[Demo] Data structure:', {
      qber: data.qber,
      eve_detected: data.eve_detected,
      secure: data.secure,
      your_bits_sample: data.your_bits_sample,
      your_bases_sample: data.your_bases_sample,
      your_measurements_sample: data.your_measurements_sample,
      eve_actions: data.eve_actions,
      eve_stats: data.eve_stats,
      key_length_sifted: data.key_length_sifted
    });
    
    // Back-compat only: authoritative steps come from eve_demo_state
    stateRef.current.setResult(data);
    stateRef.current.setQber(data.qber);
    stateRef.current.setEveDetected(data.eve_detected);
    stateRef.current.setIsSecure(data.secure);
    if (data.eve_stats) stateRef.current.setEveStats(data.eve_stats);
  }, []); // NO dependencies - stable forever
  
  const handleParticipantJoined = useCallback((data) => {
    console.log('[WebSocket] Participant joined event received:', data);
    
    if (data.participants) {
      console.log('Setting new participants:', data.participants);
      stateRef.current.setParticipants(data.participants);
    }
    if (data.status) {
      console.log('Setting new status:', data.status);
      stateRef.current.setStatus(data.status);
    }
    
    // Also fetch fresh data from backend
    setTimeout(() => {
      if (stateRef.current.fetchSessionStatus) {
        stateRef.current.fetchSessionStatus();
      }
    }, 500);
  }, []); // Stable
  
  const handleDemoStarting = useCallback((data) => {
    console.log('[Demo] Starting:', data);
    stateRef.current.setStatus('active');
    stateRef.current.setCurrentStep(1);
    stateRef.current.setInterceptionRate((data.interception_rate || 0.5) * 100);
  }, []); // Stable
  
  const handleQubitSent = useCallback((data) => {
    console.log('[Qubit] Sent:', data);
    stateRef.current.setQubits(prev => [...prev, { ...data, type: 'sent' }]);
  }, []); // Stable
  
  const handleQubitIntercepted = useCallback((data) => {
    console.log('[Eve] Qubit intercepted:', data);
    stateRef.current.setQubits(prev => {
      const updated = [...prev];
      const idx = updated.findIndex(q => q.qubit_index === data.qubit_index);
      if (idx >= 0) {
        updated[idx] = { ...updated[idx], intercepted: true, ...data };
      }
      return updated;
    });
  }, []); // Stable
  
  const handleQubitMeasured = useCallback((data) => {
    console.log('[Bob] Qubit measured:', data);
    stateRef.current.setQubits(prev => {
      const updated = [...prev];
      const idx = updated.findIndex(q => q.qubit_index === data.qubit_index);
      if (idx >= 0) {
        updated[idx] = { ...updated[idx], measured: true, bob_result: data.measurement };
      }
      return updated;
    });
  }, []); // Stable
  
  const handleDetection = useCallback((data) => {
    console.log('[Security] Eve detection:', data);
    stateRef.current.setEveDetected(data.eve_detected);
    stateRef.current.setQber(data.qber);
  }, []); // Stable
  
  const handleEveCaught = useCallback((data) => {
    console.log('[Demo] Eve caught:', data);
    stateRef.current.setEveDetected(data.caught);
  }, []); // Stable
  
  const handleSessionEnded = useCallback((data) => {
    console.log('[Demo] Session ended:', data);
    stateRef.current.setStatus('disconnected');
    // Don't clear sessionId here - let user manually leave
  }, []); // Stable

  const seedQubits = useCallback((count = 8) => {
    return Array.from({ length: count }).map((_, i) => ({
      qubit_index: i,
      bit: i % 2,
      basis: (i + 1) % 2,
      status: 'sent'
    }));
  }, []);

  const handleDemoAction = useCallback((payload) => {
    console.log('[Action] Demo action received via WebSocket:', payload);
    // Update local session log immediately for responsive UI
    setSessionLog(prev => {
      const newLog = Array.isArray(prev) ? [...prev] : [];
      // Add timestamp if missing
      const entry = { 
        ...payload, 
        timestamp: new Date().toISOString(),
        id: Date.now() + Math.random().toString(36).substr(2, 9)
      };
      // Keep last 20 events, newest first
      return [entry, ...newLog].slice(0, 20);
    });

    // If shared message, reflect it in UI immediately
    if ((payload.action === 'share_message' || payload.action === 'encrypt_message') && payload.data?.message) {
      setMessage(payload.data.message);
      try {
        const msg = payload.data.message;
        const encoded = btoa(unescape(encodeURIComponent(msg)));
        setEncryptedMessage(encoded.slice(0, 64) + (encoded.length > 64 ? '…' : ''));
        setDecryptedMessage(msg);
      } catch (e) {
        // ignore encoding errors
      }
    }
    
    // Handle file share action - format message as [FILE]:filename:downloadUrl
    if (payload.action === 'share_file' && payload.data?.filename) {
      const fileId = payload.data.file_id;
      const filename = payload.data.filename;
      // Construct file message format that Bob's window expects
      const fileMessage = `[FILE]:${filename}:/api/files/download/${fileId}`;
      setMessage(fileMessage);
      setDecryptedMessage(fileMessage);
      if (payload.data.ciphertext_preview) {
        setEncryptedMessage(payload.data.ciphertext_preview);
      }
    }

    if (payload.action === 'prepare_qubits') {
      setQubits(seedQubits());
      setDemoPhase('preparation');
    }
    if (payload.action === 'encrypt_message') {
      setDemoPhase('encryption');
    }
    if (payload.action === 'transmit_qubits') {
      setQubits(prev => prev.map(q => ({ ...q, transmitted: true, status: 'sent' })));
      setDemoPhase('transmission');
    }
    if (payload.action === 'eve_intercept') {
      setQubits(prev => prev.map(q => ({ ...q, intercepted: q.qubit_index % 3 === 0, status: q.qubit_index % 3 === 0 ? 'intercepted' : q.status })));
      setDemoPhase('interception');
    }
    if (payload.action === 'bob_measure') {
      setQubits(prev => prev.map(q => ({ ...q, measured: true, status: 'measured' })));
      setDemoPhase('measurement');
    }
    if (payload.action === 'reveal_bases') {
      setQubits(prev => prev.map(q => ({ ...q, matched: true, status: 'matched' })));
      setDemoPhase('verification');
    }

    // Always refresh authoritative status (small delay)
    if (stateRef.current.fetchSessionStatus) setTimeout(() => stateRef.current.fetchSessionStatus(), 250);
  }, []);
  
  // Timeline event handlers
  const handleDemoStepChanged = useCallback((payload) => {
    console.log('📍 demo_step_changed:', payload);
    if (typeof payload.current_step === 'number') {
      setTimelinePosition(payload.current_step);
    }
    if (typeof payload.max_allowed_step === 'number') {
      setMaxAllowedStep(payload.max_allowed_step);
    }
    if (payload.event) {
      setCurrentEvent(payload.event);
    }
  }, []);
  
  const handleDemoEvent = useCallback((payload) => {
    console.log('🎬 demo_event:', payload);
    if (payload.event) {
      setCurrentEvent(payload.event);
    }
    if (typeof payload.current_step === 'number') {
      setTimelinePosition(payload.current_step);
    }
  }, []);
  
  const handleDemoControl = useCallback((payload) => {
    console.log('[Control] demo_control:', payload);
    if (typeof payload.paused === 'boolean') {
      setTimelinePaused(payload.paused);
    }
    if (typeof payload.current_step === 'number') {
      setTimelinePosition(payload.current_step);
    }
    if (typeof payload.max_allowed_step === 'number') {
      setMaxAllowedStep(payload.max_allowed_step);
    }
  }, []);
  
  const handleDemoTimeline = useCallback((payload) => {
    console.log('📜 demo_timeline:', payload);
    if (payload.events) {
      setTimeline(payload);
      setDemoMode(true);
    }
    if (typeof payload.max_allowed_step === 'number') {
      setMaxAllowedStep(payload.max_allowed_step);
    }
  }, []);
  
  // Connect and register stable WebSocket handlers once on mount
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    if (!socketInitialized.current) {
      socketService.connect(token);
      socketInitialized.current = true;
      console.log('[Socket] WebSocket connection initialized (mount)');
    }

    // Register stable handlers once
    socketService.on('eve_demo_participant_joined', handleParticipantJoined);
    socketService.on('eve_demo_starting', handleDemoStarting);
    socketService.on('eve_demo_qubit_sent', handleQubitSent);
    socketService.on('eve_demo_qubit_intercepted', handleQubitIntercepted);
    socketService.on('eve_demo_qubit_measured', handleQubitMeasured);
    socketService.on('eve_demo_result', handleDemoResult);
    socketService.on('eve_demo_detection', handleDetection);
    socketService.on('eve_demo_caught', handleEveCaught);
    socketService.on('eve_demo_ended', handleSessionEnded);
    socketService.on('eve_demo_action', handleDemoAction);
    socketService.on('eve_demo_state', handleDemoState);
    socketService.on('demo_step_changed', handleDemoStepChanged);
    socketService.on('demo_event', handleDemoEvent);
    socketService.on('demo_control', handleDemoControl);
    socketService.on('demo_timeline', handleDemoTimeline);

    console.log('[WebSocket] All stable event handlers registered (mount)');

    return () => {
      // Cleanup on unmount
      socketService.off('eve_demo_participant_joined', handleParticipantJoined);
      socketService.off('eve_demo_starting', handleDemoStarting);
      socketService.off('eve_demo_qubit_sent', handleQubitSent);
      socketService.off('eve_demo_qubit_intercepted', handleQubitIntercepted);
      socketService.off('eve_demo_qubit_measured', handleQubitMeasured);
      socketService.off('eve_demo_result', handleDemoResult);
      socketService.off('eve_demo_detection', handleDetection);
      socketService.off('eve_demo_caught', handleEveCaught);
      socketService.off('eve_demo_ended', handleSessionEnded);
      socketService.off('eve_demo_action', handleDemoAction);
      socketService.off('eve_demo_state', handleDemoState);
      socketService.off('demo_step_changed', handleDemoStepChanged);
      socketService.off('demo_event', handleDemoEvent);
      socketService.off('demo_control', handleDemoControl);
      socketService.off('demo_timeline', handleDemoTimeline);
      socketInitialized.current = false;
    };
  }, []);

  // Watch for sessionId changes to join session room and fetch status
  useEffect(() => {
    if (!sessionId) return;

    console.log('[Socket] Preparing to join session room (session effect):', sessionId);
    const doJoin = async () => {
      try {
        // Wait briefly for socket to be ready (falls back to polling below if it times out)
        await socketService.whenConnected(3000);
        console.log('[Socket] Emitting join_eve_session now for (after connect):', sessionId);
        socketService.emit('join_eve_session', { session_id: sessionId });
        return;
      } catch (e) {
        console.warn('[Socket] socket whenConnected timed out, falling back to robust poll for join:', e);
      }

      // Fallback: poll until socketService.connected becomes true
      const poll = setInterval(() => {
        if (socketService.connected) {
          clearInterval(poll);
          try {
            console.log('[Socket] Emitting join_eve_session now (fallback poll) for:', sessionId);
            socketService.emit('join_eve_session', { session_id: sessionId });
          } catch (e) {
            console.warn('[Socket] Failed to emit join in fallback poll:', e);
          }
        }
      }, 200);
    };

    doJoin();

    // Fetch latest session status
    fetchSessionStatus();
  }, [sessionId, fetchSessionStatus]);
  
  // Poll for participant updates when waiting/ready
  useEffect(() => {
    if (!sessionId || !['waiting', 'ready'].includes(status)) return;
    
    const pollInterval = setInterval(async () => {
      console.log('[Polling] Polling for participant updates...');
      const data = await fetchSessionStatus();
      
      // Authoritative demo_state is applied inside fetchSessionStatus
    }, 2000); // Poll every 2 seconds
    
    return () => clearInterval(pollInterval);
  }, [sessionId, status, result, fetchSessionStatus]);
  
  // Poll for authoritative state when session is active
  useEffect(() => {
    if (!sessionId || !['active'].includes(status)) return;
    // Keep polling until status becomes completed/aborted
    
    console.log('[Polling] Starting state polling for active session...');
    
    const pollForResult = async () => {
      const data = await fetchSessionStatus();
      // state application happens in fetchSessionStatus
      if (data?.status === 'completed' || data?.status === 'aborted') {
        // Stop polling once completed/aborted
      }
    };
    
    // Initial fetch
    pollForResult();
    
    // Poll every 1 second for state
    const pollInterval = setInterval(pollForResult, 1000);
    
    return () => clearInterval(pollInterval);
  }, [sessionId, status, fetchSessionStatus]);
  
  // Create a new session as host
  const createSession = useCallback(async (selectedRole) => {
    setLoading(true);
    setError(null);
    
    // Reset previous session data
    setMessage('');
    setEncryptedMessage(null);
    setDecryptedMessage(null);
    setResult(null);
    setCompletedActions({});
    setQubits([]);
    setCurrentStep(0);
    
    try {
      // Note: Do NOT pass interceptionRate here - Eve controls her own rate via her UI
      const { data } = await quantumAPI.startEveDemo(selectedRole, 0);
      console.log('[Session] Session created:', data);
      
      setSessionId(data.session_id);
      setSessionCode(data.session_code);
      setRole(selectedRole);
      setIsHost(true);
      setStatus('waiting');
      
      // Set participants from response
      if (data.participants) {
        setParticipants(data.participants);
      } else {
        // Fallback: create participant entry
        const username = localStorage.getItem('username') || 'You (Host)';
        setParticipants(prev => ({
          ...prev,
          [selectedRole]: { user_id: data.creator_user_id, username }
        }));
      }
      
      return data;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create session');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [interceptionRate]);
  
  // Join an existing session
  const joinSession = useCallback(async (code, selectedRole) => {
    setLoading(true);
    setError(null);
    
    // Reset previous session data
    setMessage('');
    setEncryptedMessage(null);
    setDecryptedMessage(null);
    setResult(null);
    setCompletedActions({});
    setQubits([]);
    setCurrentStep(0);
    
    try {
      const { data } = await quantumAPI.joinEveDemo(code, selectedRole);
      console.log('[Session] Joined session:', data);
      
      setSessionId(data.session_id);
      setSessionCode(code);
      setRole(selectedRole);
      setIsHost(false);
      setStatus(data.status);
      setParticipants(data.participants || {});
      
      // Immediately fetch full status
      setTimeout(() => {
        fetchSessionStatus();
      }, 500);
      
      return data;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to join session');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [fetchSessionStatus]);
  
  // Run the demo (host only)
  const runDemo = useCallback(async () => {
    if (!sessionId || !isHost) return;
    
    setLoading(true);
    setError(null);
    setCurrentStep(1); // Show "starting" state
    setQubits([]);
    setStatus('active');
    
    try {
      // Ensure socket is connected and we've joined the session room before kicking off the server run.
      await new Promise((resolve) => {
        if (socketService.connected) return resolve();
        // Wait up to 3s for connection
        let waited = 0;
        const t = setInterval(() => {
          if (socketService.connected || waited > 3000) {
            clearInterval(t);
            return resolve();
          }
          waited += 200;
        }, 200);
      });

      const { data } = await quantumAPI.runEveDemo(sessionId, {
        keyLength: keyLength,
        channelNoise: 0.02,
        use_decoy_states: useDecoyStates,
        privacy_amplification: privacyAmplification
        // Note: interceptionRate is NOT sent here - it's controlled by Eve's action
      });
      console.log('🎬 Demo initiated, waiting for WebSocket results...');
      // Authoritative state arrives via eve_demo_state or polling
      return data;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to run demo');
      setStatus('ready');
      setCurrentStep(0);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [sessionId, isHost, keyLength, useDecoyStates, privacyAmplification]);

  // Post a generic demo action to the backend (records & broadcasts)
  const postDemoAction = useCallback(async (action, data = {}) => {
    if (!sessionId) throw new Error('No session');
    setLoading(true);
    setError(null);
    try {
      const { data: res } = await quantumAPI.postEveDemoAction(sessionId, { action, data });
      // Optimistically refresh session status
      setTimeout(() => fetchSessionStatus(), 300);
      return res;
    } catch (err) {
      setError(err.response?.data?.error || 'Action failed');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [sessionId, fetchSessionStatus]);

  // High-level role actions
  const aliceShareMessage = useCallback(async (messageText) => {
    return postDemoAction('share_message', { message: messageText });
  }, [postDemoAction]);

  const alicePrepareQubits = useCallback(async () => {
    return postDemoAction('prepare_qubits');
  }, [postDemoAction]);

  const aliceEncryptMessage = useCallback(async (messageText) => {
    return postDemoAction('encrypt_message', { message: messageText });
  }, [postDemoAction]);

  const aliceTransmitQubits = useCallback(async () => {
    return postDemoAction('transmit_qubits');
  }, [postDemoAction]);

  const aliceRevealBases = useCallback(async () => {
    return postDemoAction('reveal_bases');
  }, [postDemoAction]);

  const bobMeasure = useCallback(async () => {
    return postDemoAction('bob_measure');
  }, [postDemoAction]);

  const eveInterceptNow = useCallback(async (rate = null) => {
    return postDemoAction('eve_intercept', { interception_rate: rate ?? (interceptionRate/100) });
  }, [postDemoAction, interceptionRate]);
  
  // ============================================================================
  // Timeline control functions for step-by-step demo visualization
  // ============================================================================
  
  // Fetch full timeline from backend
  const fetchTimeline = useCallback(async () => {
    if (!sessionId) return null;
    setLoading(true);
    try {
      const { data } = await quantumAPI.getEveDemoTimeline(sessionId);
      console.log('📜 Timeline fetched:', data);
      setTimeline(data);
      setTimelinePosition(data.current_step || 0);
      setTimelinePaused(data.paused ?? true);
      if (typeof data.max_allowed_step === 'number') {
        setMaxAllowedStep(data.max_allowed_step);
      }
      setDemoMode(true);
      return data;
    } catch (err) {
      console.error('Failed to fetch timeline:', err);
      setError(err.response?.data?.error || 'Failed to fetch timeline');
      return null;
    } finally {
      setLoading(false);
    }
  }, [sessionId]);
  
  // Step forward in timeline
  const stepForward = useCallback(async () => {
    if (!sessionId || !demoMode) return null;
    if (typeof maxAllowedStep === 'number' && timelinePosition >= maxAllowedStep) return null;
    try {
      const { data } = await quantumAPI.eveDemoStep(sessionId, 'next');
      setTimelinePosition(data.current_step);
      if (data.event) setCurrentEvent(data.event);
      if (typeof data.max_allowed_step === 'number') setMaxAllowedStep(data.max_allowed_step);
      return data;
    } catch (err) {
      console.error('Step forward failed:', err);
      return null;
    }
  }, [sessionId, demoMode, maxAllowedStep, timelinePosition]);
  
  // Step backward in timeline
  const stepBackward = useCallback(async () => {
    if (!sessionId || !demoMode) return null;
    try {
      const { data } = await quantumAPI.eveDemoStep(sessionId, 'previous');
      setTimelinePosition(data.current_step);
      if (data.event) setCurrentEvent(data.event);
      if (typeof data.max_allowed_step === 'number') setMaxAllowedStep(data.max_allowed_step);
      return data;
    } catch (err) {
      console.error('Step backward failed:', err);
      return null;
    }
  }, [sessionId, demoMode]);
  
  // Seek to specific position
  const seekTo = useCallback(async (position) => {
    if (!sessionId || !demoMode) return null;
    let nextPos = position;
    if (typeof maxAllowedStep === 'number') nextPos = Math.min(nextPos, maxAllowedStep);
    try {
      const { data } = await quantumAPI.eveDemoStep(sessionId, 'seek', nextPos);
      setTimelinePosition(data.current_step);
      if (data.event) setCurrentEvent(data.event);
      if (typeof data.max_allowed_step === 'number') setMaxAllowedStep(data.max_allowed_step);
      return data;
    } catch (err) {
      console.error('Seek failed:', err);
      return null;
    }
  }, [sessionId, demoMode, maxAllowedStep]);
  
  // Pause/resume/reset timeline
  const pauseTimeline = useCallback(async () => {
    if (!sessionId) return null;
    try {
      const { data } = await quantumAPI.eveDemoControl(sessionId, 'pause');
      setTimelinePaused(true);
      // Clear auto-play if active
      if (autoPlayInterval) {
        clearInterval(autoPlayInterval);
        setAutoPlayInterval(null);
      }
      return data;
    } catch (err) {
      console.error('Pause failed:', err);
      return null;
    }
  }, [sessionId, autoPlayInterval]);
  
  const resumeTimeline = useCallback(async () => {
    if (!sessionId) return null;
    try {
      const { data } = await quantumAPI.eveDemoControl(sessionId, 'resume');
      setTimelinePaused(false);
      return data;
    } catch (err) {
      console.error('Resume failed:', err);
      return null;
    }
  }, [sessionId]);
  
  const resetTimeline = useCallback(async () => {
    if (!sessionId) return null;
    try {
      const { data } = await quantumAPI.eveDemoControl(sessionId, 'reset');
      setTimelinePosition(0);
      setCurrentEvent(null);
      setTimelinePaused(true);
      if (autoPlayInterval) {
        clearInterval(autoPlayInterval);
        setAutoPlayInterval(null);
      }
      return data;
    } catch (err) {
      console.error('Reset failed:', err);
      return null;
    }
  }, [sessionId, autoPlayInterval]);
  
  // Start auto-play mode (steps through at interval)
  const startAutoPlay = useCallback(async (intervalMs = 1000) => {
    if (!sessionId || !demoMode) return;
    if (typeof maxAllowedStep === 'number' && timelinePosition >= maxAllowedStep) return;
    setTimelinePaused(false);
    
    // Clear existing interval
    if (autoPlayInterval) {
      clearInterval(autoPlayInterval);
    }
    
    const interval = setInterval(async () => {
      const result = await stepForward();
      // Stop at end or at max allowed step
      const totalSteps = timeline?.total_steps || 999;
      const maxStep = (typeof maxAllowedStep === 'number' ? maxAllowedStep : totalSteps);
      if (!result || result.current_step >= totalSteps || result.current_step >= maxStep) {
        clearInterval(interval);
        setAutoPlayInterval(null);
        setTimelinePaused(true);
      }
    }, intervalMs);
    
    setAutoPlayInterval(interval);
    
    // Notify backend
    try {
      await quantumAPI.eveDemoControl(sessionId, 'auto_play', intervalMs);
    } catch (e) {
      console.warn('Auto-play notification failed:', e);
    }
  }, [sessionId, demoMode, autoPlayInterval, stepForward, timeline, maxAllowedStep, timelinePosition]);
  
  // Stop auto-play
  const stopAutoPlay = useCallback(() => {
    if (autoPlayInterval) {
      clearInterval(autoPlayInterval);
      setAutoPlayInterval(null);
    }
    setTimelinePaused(true);
  }, [autoPlayInterval]);
  
  // Filter timeline events by visibility for current role
  const getVisibleEvents = useCallback(() => {
    if (!timeline || !timeline.events || !role) return [];
    return timeline.events.filter(e => {
      const visibility = e.visibility;
      return visibility && visibility !== 'none';
    });
  }, [timeline, role]);
  
  // Get current event data for the role
  const getCurrentEventForRole = useCallback(() => {
    if (!currentEvent || !role) return null;
    const visibility = currentEvent.visibility;
    if (!visibility || visibility === 'none') return null;
    return {
      ...currentEvent,
      isFullVisibility: visibility === 'full',
      isPartialVisibility: visibility === 'partial',
      isDelayedVisibility: visibility === 'delayed'
    };
  }, [currentEvent, role]);

  // Upload a file and share it to the demo session
  const aliceShareFile = useCallback(async (file) => {
    if (!file) throw new Error('No file');
    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('quantum_provenance', 'true');
      form.append('quantum_variant', 'bb84');
      form.append('quantum_channel_noise', '0.02');
      const { data } = await filesAPI.uploadFile(form);
      // Upload response returns { file: {...} }
      const fileObj = data?.file || {};
      const fileId = fileObj.id || data.file_id || data.id || data.fileId;
      const filename = fileObj.original_filename || data.filename || data.name || file.name;
      if (!fileId) {
        throw new Error('Upload did not return file id');
      }
      let plaintextPreview = null;
      let ciphertextPreview = null;
      try {
        const text = await file.text();
        plaintextPreview = text.slice(0, 160);
      } catch (e) {
        plaintextPreview = '[binary file]';
      }

      try {
        const encRes = await filesAPI.downloadEncrypted(fileId);
        const buf = await encRes.data.arrayBuffer();
        const bytes = new Uint8Array(buf.slice(0, 64));
        const binary = String.fromCharCode(...bytes);
        ciphertextPreview = btoa(binary);
      } catch (e) {
        ciphertextPreview = '[ciphertext unavailable]';
      }

      // Share to Bob via QKD so he can decrypt
      let bobUsername = participants?.bob?.username;
      if (!bobUsername) {
        // Try to refresh participants if not yet loaded
        try {
          const latest = await fetchSessionStatus();
          bobUsername = latest?.participants?.bob?.username || participants?.bob?.username;
        } catch (e) { /* ignore */ }
      }
      if (!bobUsername) {
        throw new Error('Bob must join before sharing files');
      }

      const shareRes = await filesAPI.shareFile(fileId, bobUsername, {
        qkd_variant: useDecoyStates ? 'bb84+decoy' : 'bb84',
        channel_noise: 0.02,
        privacy_amplification: privacyAmplification
      });
      const sharedFileId = shareRes?.data?.file_id || fileId;

      await postDemoAction('share_file', {
        file_id: sharedFileId,
        filename,
        recipient: bobUsername,
        plaintext_preview: plaintextPreview,
        ciphertext_preview: ciphertextPreview,
        use_decoy_states: useDecoyStates
      });
      // Refresh status
      setTimeout(() => fetchSessionStatus(), 400);
      return { fileId, filename };
    } catch (err) {
      setError(err.response?.data?.error || 'File upload failed');
      throw err;
    } finally {
      setLoading(false);
    }
  }, [postDemoAction, fetchSessionStatus, participants]);
  
  // Leave the session
  const leaveSession = useCallback(async () => {
    if (!sessionId) return;
    
    try {
      await quantumAPI.leaveEveDemo(sessionId);
    } catch (err) {
      console.error('Leave session error:', err);
    }
    
    // Reset ALL state including message/file data
    setSessionId(null);
    setSessionCode('');
    setRole(null);
    setStatus('disconnected');
    setParticipants({ alice: null, bob: null, eve: null });
    setCurrentStep(0);
    setQubits([]);
    setResult(null);
    setQber(null);
    setEveDetected(null);
    setIsSecure(null);
    setEveStats(null);
    // Clear message/file state
    setMessage('');
    setEncryptedMessage(null);
    setDecryptedMessage(null);
    setCompletedActions({});
    setRequiredActions([]);
  }, [sessionId]);
  
  // End the session (host only)
  const endSession = useCallback(async () => {
    if (!sessionId) return;
    
    try {
      await quantumAPI.endEveDemo(sessionId);
    } catch (err) {
      console.error('End session error:', err);
    }
    
    await leaveSession();
  }, [sessionId, leaveSession]);
  
  // Reset for new demo
  const resetDemo = useCallback(() => {
    setCurrentStep(0);
    setQubits([]);
    setQuantumKey(null);
    setEncryptedMessage(null);
    setDecryptedMessage(null);
    setQber(null);
    setEveDetected(null);
    setIsSecure(null);
    setEveStats(null);
    setResult(null);
    setStatus('ready');
    // Clear message/file state for fresh demo
    setMessage('');
    setCompletedActions({});
  }, []);
  
  const value = {
    // Session
    sessionId,
    sessionCode,
    role,
    status,
    isHost,
    participants,
    
    // Settings
    message, setMessage,
    interceptionRate, setInterceptionRate,
    keyLength, setKeyLength,
    useDecoyStates, setUseDecoyStates,
    privacyAmplification, setPrivacyAmplification,
    
    // Demo state
    currentStep, setCurrentStep,
    qubits,
    quantumKey, setQuantumKey,
    encryptedMessage, setEncryptedMessage,
    decryptedMessage, setDecryptedMessage,
    qber,
    eveDetected,
    isSecure,
    eveStats,
    result,
    sessionLog,
    
    // Results extended data - robustly resolve based on role and available data
    aliceBitsSample: result?.alice_bits_sample || (role === 'alice' ? result?.your_bits_sample : []) || [],
    aliceBasesSample: result?.alice_bases_sample || (role === 'alice' ? result?.your_bases_sample : []) || [],
    bobMeasurementsSample: result?.bob_measurements_sample || (role === 'bob' ? result?.your_measurements_sample : []) || [],
    bobBasesSample: result?.bob_bases_sample || (role === 'bob' ? result?.your_bases_sample : []) || [],
    siftedKeySample: result?.sifted_key_sample || [],
    isDecoySample: result?.is_decoy_sample || [],
    amplificationStats: result?.amplification_stats || null,
    
    // Actions
    createSession,
    joinSession,
    runDemo,
    // Actions
    postDemoAction,
    aliceShareMessage,
    alicePrepareQubits,
    aliceEncryptMessage,
    aliceTransmitQubits,
    aliceRevealBases,
    bobMeasure,
    eveInterceptNow,
    aliceShareFile,
    leaveSession,
    endSession,
    resetDemo,
    // Interactive controls
    interactiveRun,
    requiredActions,
    completedActions,
    pendingResult,
    
    // Timeline state and controls
    demoMode, setDemoMode,
    timeline,
    timelinePosition,
    timelinePaused,
    maxAllowedStep,
    currentEvent,
    demoPhase,
    fetchTimeline,
    stepForward,
    stepBackward,
    seekTo,
    pauseTimeline,
    resumeTimeline,
    resetTimeline,
    startAutoPlay,
    stopAutoPlay,
    getVisibleEvents,
    getCurrentEventForRole,
    
    // Debug helpers
    applyPendingResult: () => {
      if (!pendingResult) return false;
      const r = pendingResult;
      setPendingResult(null);
      setResult(r);
      setQber(r.qber);
      setEveDetected(r.eve_detected);
      setIsSecure(r.secure);
      if (r.eve_stats) setEveStats(r.eve_stats);
      setCurrentStep(2);
      setTimeout(() => setCurrentStep(3), 500);
      setTimeout(() => setCurrentStep(4), 1000);
      setTimeout(() => { setCurrentStep(5); setStatus('completed'); }, 1500);
      return true;
    },
    
    // UI
    error, setError,
    loading
  };
  
  return (
    <DemoContext.Provider value={value}>
      {children}

      {/* Debug overlay (visible when ?debug in URL) */}
      {typeof window !== 'undefined' && window.location && window.location.search.includes('debug') && (
        <div style={{position:'fixed',right:12,bottom:12,zIndex:9999,background:'rgba(0,0,0,0.7)',color:'#fff',padding:12,borderRadius:8,width:360,maxHeight:'60vh',overflow:'auto',fontSize:12}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
            <strong>Demo Debug</strong>
            <button onClick={() => { navigator.clipboard.writeText(JSON.stringify({sessionId, status, currentStep, requiredActions, completedActions: Object.keys(completedActions).filter(k=>completedActions[k])})); }} style={{background:'#222',color:'#fff',border:'none',padding:'4px 8px',borderRadius:4}}>Copy</button>
          </div>
          <div style={{marginBottom:8}}><strong>sessionId:</strong> {sessionId || '—'}</div>
          <div style={{marginBottom:8}}><strong>status:</strong> {status} <strong style={{marginLeft:8}}>step:</strong> {currentStep}</div>
          <div style={{marginBottom:8}}><strong>pendingResult:</strong> {pendingResult ? 'YES' : 'NO'}</div>
          <div style={{marginBottom:8}}><strong>requiredActions:</strong> {requiredActions?.join(', ') || '—'}</div>
          <div style={{marginBottom:8}}><strong>completedActions:</strong> {Object.keys(completedActions).filter(k=>completedActions[k]).join(', ') || '—'}</div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <button onClick={() => { console.log('DEBUG: force apply', value.applyPendingResult()); }} style={{padding:'6px 8px',borderRadius:6,background:'#0b74de',color:'#fff',border:'none'}}>Force Apply Pending</button>
            <button onClick={async () => { try { await postDemoAction('bob_measure'); } catch(e){console.error(e);} }} style={{padding:'6px 8px',borderRadius:6,background:'#1f8e3e',color:'#fff',border:'none'}}>Simulate bob_measure</button>
            <button onClick={async () => { try { await postDemoAction('share_message', { message }); } catch(e){console.error(e);} }} style={{padding:'6px 8px',borderRadius:6,background:'#6a1b9a',color:'#fff',border:'none'}}>Simulate share_message</button>
            <button onClick={async () => { try { await postDemoAction('reveal_bases'); } catch(e){console.error(e);} }} style={{padding:'6px 8px',borderRadius:6,background:'#d84315',color:'#fff',border:'none'}}>Simulate reveal_bases</button>
          </div>
        </div>
      )}
    </DemoContext.Provider>
  );
};

export default DemoContext;
