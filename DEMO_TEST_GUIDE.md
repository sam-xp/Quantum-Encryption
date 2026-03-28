# Testing Multi-Window Quantum Demo

## Test Steps

### Terminal 1 - Backend
```bash
cd D:\Quantum_Encryption\backend
python app.py
```

### Terminal 2 - Frontend  
```bash
cd D:\Quantum_Encryption\frontend
npm run dev
```

## Testing Flow

### 1. Open Alice (Host) Window
1. Navigate to http://localhost:5173/quantum-demo
2. Click "Create Session as Alice"
3. You should see:
   - Session code (e.g., EVE-0001)
   - Your participant badge showing "Alice (You)"
   - Status: "Waiting for Participants"

**Check browser console for:**
```
✅ Session created: {session_id, session_code, participants: {alice: {...}}}
🔗 Joining session room: [session_id]
📊 Session status fetched: {...}
```

### 2. Open Bob Window (Separate Tab)
1. Open new tab: http://localhost:5173/quantum-demo
2. Enter session code from Alice
3. Click "Join as Bob"
4. You should see:
   - All 3 participant badges
   - Alice and Bob filled in
   - Eve showing "Waiting..."

**Check Alice's console for:**
```
🔔 Participant joined event received: {participants: {alice, bob}}
📊 Session status fetched: {...}
```

### 3. Open Eve Window (Third Tab)
1. Open new tab: http://localhost:5173/quantum-demo
2. Enter same session code
3. Click "Join as Eve (Eavesdropper)"
4. All three windows should now show:
   - All participants ready
   - Status: "Ready to Start"
   - Alice window shows "Start Quantum Transmission" button

### 4. Run Demo (Alice's Window)
1. In Alice's window, click "Start Quantum Transmission"
2. Watch all three windows update in real-time:
   - Alice: Shows key generation, encryption
   - Eve: Shows interception attempts, basis guessing
   - Bob: Shows reception, QBER check, decryption

## Debugging

If participants don't show up:

1. **Check backend logs** - Should see:
   ```
   📢 Emitted eve_demo_participant_joined to room: eve_session_[id]
   ```

2. **Check browser console** - Should see:
   ```
   🔌 WebSocket connection initialized
   🔗 Joining session room: [id]
   🔔 Participant joined event received
   ```

3. **Check Network tab** - WebSocket connection should be established to `ws://localhost:5000/socket.io/`

4. **Verify polling** - Every 3 seconds should see:
   ```
   🔄 Polling for participant updates...
   📊 Session status fetched
   ```
