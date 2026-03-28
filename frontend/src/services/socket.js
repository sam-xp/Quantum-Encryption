// services/socket.js
// WebSocket service for real-time notifications

import { io } from 'socket.io-client';

const SOCKET_URL = 'http://localhost:5000';

class SocketService {
  constructor() {
    this.socket = null;
    this.connected = false;
    this._pendingListeners = {}; // { eventName: Set(callbacks) }
    this._registeredListeners = {}; // { eventName: Set(callbacks) } - avoid duplicate registrations
    this._listenerWrappers = {}; // { eventName: Map(originalCallback -> wrapper) }
    this._seenEmitIds = new Map(); // { eventName: Map(emit_id -> timestamp) }
    this._reconnectCallbacks = new Set(); // callbacks to fire on reconnect
    this._seenCleanupInterval = setInterval(() => {
      // Remove emit_ids older than 30s
      const now = Date.now();
      const ttl = 30 * 1000;
      for (const [evt, map] of this._seenEmitIds.entries()) {
        for (const [id, ts] of map.entries()) {
          if (now - ts > ttl) map.delete(id);
        }
        if (map.size === 0) this._seenEmitIds.delete(evt);
      }
    }, 5000);
    this._connectPromise = null;
    this._connectResolve = null;
  }

  connect(token) {
    console.log('[Socket] connect() called with token:', token ? 'exists' : 'missing');
    
    if (this.socket && this.connected) {
      console.log('[Socket] Already connected, reusing socket');
      return this.socket;
    }

    // If socket exists but not connected (stale), destroy it first
    if (this.socket) {
      console.log('[Socket] Destroying stale socket before reconnecting');
      this.socket.disconnect();
      this.socket = null;
    }

    console.log('[Socket] Creating new WebSocket connection to:', SOCKET_URL);
    // Explicitly connect to the root namespace '/' with auth token
    this.socket = io(SOCKET_URL + '/', {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      transports: ['polling', 'websocket'] // Start with polling, upgrade to websocket
    });

    // Re-attach ALL known listeners (both pending and previously registered) to new socket
    // First: previously registered listeners from _registeredListeners
    const allCallbacksToReattach = {}; // { event: [callback, ...] }

    // Gather from pending
    Object.entries(this._pendingListeners).forEach(([event, callbacks]) => {
      if (!allCallbacksToReattach[event]) allCallbacksToReattach[event] = [];
      callbacks.forEach(cb => allCallbacksToReattach[event].push(cb));
    });

    // Gather from registered (these were on the old socket but need to go on the new one)
    Object.entries(this._registeredListeners).forEach(([event, callbacks]) => {
      if (!allCallbacksToReattach[event]) allCallbacksToReattach[event] = [];
      callbacks.forEach(cb => {
        // Avoid duplicates with pending
        if (!allCallbacksToReattach[event].includes(cb)) {
          allCallbacksToReattach[event].push(cb);
        }
      });
    });

    // Clear old tracking state — we're rebuilding from scratch on the new socket
    this._registeredListeners = {};
    this._listenerWrappers = {};
    this._pendingListeners = {};

    // Re-register all callbacks with fresh wrappers on the new socket
    Object.entries(allCallbacksToReattach).forEach(([event, callbacks]) => {
      callbacks.forEach(cb => {
        this._registerOnSocket(event, cb);
      });
    });

    this.socket.on('connect', () => {
      console.log('[Socket] WebSocket connected', { id: this.socket.id, transport: this.socket.io?.engine?.transport?.name });
      this.connected = true;
      // Resolve any pending whenConnected promise
      if (this._connectResolve) {
        try { this._connectResolve(); } catch (e) { /* ignore */ }
        this._connectResolve = null;
        this._connectPromise = null;
      }
      // Notify all reconnect listeners so components can re-fetch data
      this._reconnectCallbacks.forEach(cb => {
        try { cb(); } catch (e) { console.error('[Socket] Reconnect callback error:', e); }
      });
    });

    this.socket.on('disconnect', (reason) => {
      console.log('[Socket] WebSocket disconnected', { reason });
      this.connected = false;
    });

    this.socket.on('connected', (data) => {
      console.log('[Socket] Socket authenticated:', data);
    });

    this.socket.on('connect_error', (error) => {
      console.error('[Socket] WebSocket connection error:', error);
    });
    
    // Catch-all listener to debug what events are being received
    this.socket.onAny((eventName, ...args) => {
      console.log(`[Socket] Received event: "${eventName}"`, ...args);
    });

    return this.socket;
  }

  // Returns a promise that resolves when the socket is connected (or immediately if already connected).
  // Optional timeout in ms rejects if not connected within the timeout.
  whenConnected(timeoutMs = 3000) {
    if (this.connected) return Promise.resolve();
    if (!this._connectPromise) {
      this._connectPromise = new Promise((resolve) => { this._connectResolve = resolve; });
    }
    if (!timeoutMs) return this._connectPromise;
    return Promise.race([
      this._connectPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Socket connect timeout')), timeoutMs))
    ]);
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
    // Clear all tracking state so next connect() starts fresh
    this._registeredListeners = {};
    this._listenerWrappers = {};
    this._pendingListeners = {};
  }

  /**
   * Register a callback to be called whenever the socket (re)connects.
   * Useful for components that need to re-fetch data on reconnection.
   */
  onReconnect(callback) {
    this._reconnectCallbacks.add(callback);
  }

  offReconnect(callback) {
    this._reconnectCallbacks.delete(callback);
  }

  /**
   * Internal: register a callback on the live socket with a dedup wrapper.
   */
  _registerOnSocket(event, callback) {
    if (!this.socket) return false;

    const makeWrapper = (orig) => {
      return (...args) => {
        try {
          const payload = args && args.length ? args[0] : undefined;
          const emitId = payload && payload.emit_id;
          if (emitId) {
            let map = this._seenEmitIds.get(event);
            if (!map) { map = new Map(); this._seenEmitIds.set(event, map); }
            if (map.has(emitId)) return; // Duplicate
            map.set(emitId, Date.now());
          }
        } catch (e) { /* ignore dedupe errors */ }
        try { orig(...args); } catch (e) { console.error('Listener callback error', e); }
      };
    };

    if (!this._registeredListeners[event]) this._registeredListeners[event] = new Set();
    if (!this._listenerWrappers[event]) this._listenerWrappers[event] = new Map();

    if (!this._registeredListeners[event].has(callback)) {
      const wrapper = makeWrapper(callback);
      this.socket.on(event, wrapper);
      this._registeredListeners[event].add(callback);
      this._listenerWrappers[event].set(callback, wrapper);
      console.log(`[Socket] Registered listener: ${event}`);
      return true;
    }
    return false;
  }

  on(event, callback) {
    console.log(`[Socket] Attempting to register listener: ${event}, socket exists: ${!!this.socket}`);

    if (this.socket) {
      this._registerOnSocket(event, callback);
    } else {
      // Queue listener until socket is available
      if (!this._pendingListeners[event]) this._pendingListeners[event] = new Set();
      this._pendingListeners[event].add(callback);
      console.log(`[Socket] Queued listener until socket available: ${event}`);
    }
  }

  off(event, callback) {
    if (this.socket) {
      if (this._registeredListeners[event] && this._registeredListeners[event].has(callback)) {
        const wrapper = this._listenerWrappers[event]?.get(callback) || callback;
        this.socket.off(event, wrapper);
        this._registeredListeners[event].delete(callback);
        this._listenerWrappers[event]?.delete(callback);
      }
    }

    // Also remove from pending listeners if present
    if (this._pendingListeners[event]) {
      this._pendingListeners[event].delete(callback);
      if (this._pendingListeners[event].size === 0) delete this._pendingListeners[event];
    }
  }

  emit(event, data) {
    console.log(`[Socket] Attempting to emit: "${event}"`, data);
    console.log(`Socket exists: ${!!this.socket}, Connected: ${this.connected}`);
    
    if (this.socket && this.connected) {
      this.socket.emit(event, data);
      console.log(`[Socket] Emitted: "${event}"`);
    } else {
      console.error(`[Socket] Cannot emit "${event}" - Socket not ready!`);
    }
  }
  
  getSocketState() {
    return {
      exists: !!this.socket,
      connected: this.connected,
      socketConnected: this.socket?.connected,
      socketId: this.socket?.id,
      namespace: this.socket?.nsp,
      transport: this.socket?.io?.engine?.transport?.name,
      hasListeners: this.socket ? Object.keys(this.socket._callbacks || {}).length : 0
    };
  }
}

export default new SocketService();
