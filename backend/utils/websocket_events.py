# utils/websocket_events.py
# WebSocket event handlers for real-time notifications

from flask_socketio import emit, join_room, leave_room
from flask_jwt_extended import decode_token
from models import User

# Store connected users {user_id: session_id}
connected_users = {}


def init_socketio_events(socketio):
    """Initialize SocketIO event handlers"""
    
    @socketio.on('connect')
    def handle_connect(auth):
        """Handle client connection"""
        print(f"\n=== WebSocket CONNECT Event ===")
        print(f"Auth data: {auth}")
        print(f"Request SID: {request.sid}")
        print(f"Namespace: {request.namespace}")
        
        try:
            # Authenticate user from token
            token = auth.get('token') if auth else None
            
            if not token:
                print("[Error] WebSocket connection rejected: No token provided")
                return False
            
            print(f"[Success] Token received: {token[:20]}...")
            
            # Decode JWT token
            decoded = decode_token(token)
            user_id = decoded.get('sub')
            
            print(f"[Success] Decoded user_id: {user_id} (type: {type(user_id)})")
            
            # Convert to int if it's a string
            if isinstance(user_id, str):
                user_id = int(user_id)
            
            # Join user-specific room
            room = f'user_{user_id}'
            join_room(room)
            
            print(f"[Success] User joined room: {room}")
            
            # Store connection
            connected_users[user_id] = request.sid
            
            user = User.query.get(user_id)
            username = user.username if user else f"User#{user_id}"
            
            print(f"[Success] WebSocket connected: {username} (room: {room}, sid: {request.sid})")
            print(f"[Success] Total connected users: {len(connected_users)}")
            print(f"[Info] All connected SIDs: {list(connected_users.values())}")
            print(f"=== CONNECT Complete ===\n")
            
            # Send connection confirmation
            emit('connected', {
                'message': 'Successfully connected to quantum encryption server',
                'user_id': user_id,
                'room': room
            })
            
            # Send a test broadcast immediately to verify it works
            import time
            time.sleep(0.5)  # Small delay to ensure client is ready
            socketio.emit('test_broadcast', {'message': 'Test broadcast from server'}, namespace='/')
            print(f"[Test] Sent test_broadcast to namespace '/'")
            
            return True
            
        except Exception as e:
            print(f"[Error] WebSocket connection error: {e}")
            import traceback
            traceback.print_exc()
            return False
    
    
    @socketio.on('disconnect')
    def handle_disconnect():
        """Handle client disconnection"""
        try:
            # Find and remove user
            user_id = None
            for uid, sid in list(connected_users.items()):
                if sid == request.sid:
                    user_id = uid
                    del connected_users[uid]
                    break
            
            if user_id:
                room = f'user_{user_id}'
                leave_room(room)
                print(f"WebSocket disconnected: User#{user_id}")
            
        except Exception as e:
            print(f"WebSocket disconnect error: {e}")
    
    
    @socketio.on('ping')
    def handle_ping():
        """Handle ping for keep-alive"""
        emit('pong', {'timestamp': time.time()})
    
    
    @socketio.on('join_eve_session')
    def handle_join_eve_session(data):
        """Join an Eve demo session room for real-time updates"""
        try:
            session_id = data.get('session_id')
            print(f"\n=== JOIN_EVE_SESSION Event ===")
            print(f"Data received: {data}")
            print(f"Session ID: {session_id}")
            print(f"Request SID: {request.sid}")
            
            if session_id:
                room = f'eve_session_{session_id}'
                join_room(room)
                print(f"[Success] User joined Eve session room: {room}")
                
                # Emit confirmation back to the specific client
                emit('eve_session_joined', {
                    'session_id': session_id,
                    'room': room,
                    'sid': request.sid
                })
                print(f"[Success] Emitted eve_session_joined confirmation to {request.sid}")
                
                # Send a test event immediately to verify the connection works
                emit('test_eve_event', {
                    'message': 'Test event after joining session',
                    'session_id': session_id,
                    'timestamp': time.time()
                })
                print(f"[Test] Sent test_eve_event to verify connection")
            else:
                print(f"[Error] No session_id provided")
        except Exception as e:
            print(f"[Error] Error joining Eve session room: {e}")
            import traceback
            traceback.print_exc()
    
    
    @socketio.on('leave_eve_session')
    def handle_leave_eve_session(data):
        """Leave an Eve demo session room"""
        try:
            session_id = data.get('session_id')
            if session_id:
                room = f'eve_session_{session_id}'
                leave_room(room)
                print(f"[Info] User left Eve session room: {room}")
        except Exception as e:
            print(f"[Error] Error leaving Eve session room: {e}")
    
    
    return socketio


def notify_file_shared(recipient_id, sender_username, filename, file_id):
    """Send notification when file is shared"""
    from app import socketio
    
    room = f'user_{recipient_id}'
    
    print(f"[Notify] Helper: Emitting 'file_shared' to room: {room}")
    
    # Emit to specific room - room parameter broadcasts to all in room by default
    socketio.emit('file_shared', {
        'message': f'{sender_username} shared "{filename}" with you',
        'sender': sender_username,
        'filename': filename,
        'file_id': file_id,
        'timestamp': time.time()
    }, room=room)
    
    print(f"[Success] Helper: Notification sent to room {room}")


def notify_file_downloaded(sender_id, recipient_username, filename):
    """Send notification when file is downloaded"""
    from app import socketio
    
    room = f'user_{sender_id}'
    
    socketio.emit('file_downloaded', {
        'message': f'{recipient_username} downloaded "{filename}"',
        'recipient': recipient_username,
        'filename': filename,
        'timestamp': time.time()
    }, room=room)
    
    print(f"Notification sent to user#{sender_id}: File downloaded by {recipient_username}")


def notify_key_request(recipient_id, sender_username, key_type):
    """Send notification when key sharing is requested"""
    from app import socketio
    
    room = f'user_{recipient_id}'
    
    socketio.emit('key_request', {
        'message': f'{sender_username} requested to share a {key_type} key',
        'sender': sender_username,
        'key_type': key_type,
        'timestamp': time.time()
    }, room=room)
    
    print(f"Notification sent to user#{recipient_id}: Key request from {sender_username}")


# Import time and request from flask
import time
from flask import request


def broadcast_file_shared_notification(socketio_instance, sender_username, filename, file_id, recipient_id):
    """
    Broadcast file_shared event to all connected clients
    Called from route handlers
    """
    notification_data = {
        'message': f'{sender_username} shared "{filename}" with you',
        'sender': sender_username,
        'filename': filename,
        'file_id': file_id,
        'recipient_id': recipient_id,
        'timestamp': time.time()
    }
    
    print(f"[Notify] broadcast_file_shared_notification called")
    print(f"[Data] {notification_data}")
    
    # Use the socketio instance's emit method
    socketio_instance.emit('file_shared', notification_data, namespace='/')
    
    print(f"[Success] Emit called on socketio instance")


def notify_files_updated(user_id, action, file_id=None, filename=None, extra=None):
    """
    Notify a user that their file list has changed.
    Actions: 'shared', 'deleted', 'revoked', 'uploaded'
    Frontend should refresh file lists when receiving this event.
    """
    from app import socketio
    
    room = f'user_{user_id}'
    payload = {
        'action': action,
        'file_id': file_id,
        'filename': filename,
        'timestamp': time.time()
    }
    if extra:
        payload.update(extra)
    
    socketio.emit('files_updated', payload, room=room, namespace='/')
    print(f"[Files] files_updated emitted to {room}: action={action}, file={filename}")


def notify_qber_alert(user_id, qber, threshold=0.11, session_id=None):
    """
    Send real-time QBER (Quantum Bit Error Rate) alert to user.
    
    Triggered when QBER exceeds security threshold during key generation.
    QBER > 11% indicates potential eavesdropping or channel issues.
    
    Args:
        user_id: Target user ID
        qber: Observed QBER value (0.0 to 1.0)
        threshold: Security threshold (default 11%)
        session_id: Optional QKD session ID
    """
    from app import socketio
    
    room = f'user_{user_id}'
    
    if qber >= threshold:
        severity = 'critical'
        message = f'CRITICAL: QBER {qber:.2%} exceeds security threshold ({threshold:.0%})! Possible eavesdropping detected.'
    elif qber >= threshold * 0.7:  # 70% of threshold is warning
        severity = 'warning'
        message = f'WARNING: QBER {qber:.2%} approaching threshold ({threshold:.0%}). Monitor channel quality.'
    else:
        severity = 'info'
        message = f'INFO: QBER {qber:.2%} within acceptable range.'
    
    payload = {
        'type': 'qber_alert',
        'qber': qber,
        'threshold': threshold,
        'severity': severity,
        'message': message,
        'session_id': session_id,
        'timestamp': time.time()
    }
    
    socketio.emit('qber_alert', payload, room=room, namespace='/')
    print(f"[QBER] Alert to {room}: {severity} - QBER={qber:.2%}")


def notify_security_event(user_id, event_type, details=None):
    """
    Send real-time security event notifications.
    
    Event types:
    - 'pns_attack_detected': Photon Number Splitting attack detected (decoy-state)
    - 'bell_violation': CHSH test detected Bell inequality violation
    - 'entanglement_verified': Entanglement confirmed via CHSH test
    - 'key_compromised': Key security potentially compromised
    - 'security_upgrade': Security level upgraded
    
    Args:
        user_id: Target user ID
        event_type: Type of security event
        details: Additional event-specific details
    """
    from app import socketio
    
    room = f'user_{user_id}'
    
    severity_map = {
        'pns_attack_detected': 'critical',
        'key_compromised': 'critical',
        'bell_violation': 'info',
        'entanglement_verified': 'success',
        'security_upgrade': 'success'
    }
    
    message_map = {
        'pns_attack_detected': 'ALERT: PNS Attack Detected! Decoy-state analysis indicates photon number splitting attack.',
        'key_compromised': 'Key Security Compromised! Do not use this key for encryption.',
        'bell_violation': 'Bell Inequality Violation confirmed - quantum correlations verified.',
        'entanglement_verified': 'Quantum Entanglement Verified via CHSH test.',
        'security_upgrade': 'Security Level Upgraded based on verification results.'
    }
    
    payload = {
        'type': 'security_event',
        'event_type': event_type,
        'severity': severity_map.get(event_type, 'info'),
        'message': message_map.get(event_type, f'Security event: {event_type}'),
        'details': details or {},
        'timestamp': time.time()
    }
    
    socketio.emit('security_event', payload, room=room, namespace='/')
    print(f"[Security] Event to {room}: {event_type}")


# ============================================================================
# Eve (Eavesdropper) Demo WebSocket Events
# ============================================================================

def notify_eve_demo_update(participant_ids, event_type, data, session_id=None):
    """
    Send Eve demo updates to all participants (Alice, Bob, Eve).
    
    Event types:
    - 'eve_demo_created': New demo session created
    - 'eve_demo_participant_joined': A participant joined the demo
    - 'eve_demo_ready': All participants are ready
    - 'eve_demo_starting': Demo is starting
    - 'eve_demo_qubit_sent': Alice sent a qubit (step-by-step animation)
    - 'eve_demo_qubit_intercepted': Eve intercepted a qubit
    - 'eve_demo_qubit_measured': Bob measured a qubit
    - 'eve_demo_result': Final demo results
    
    Args:
        participant_ids: List of user IDs to notify
        event_type: Type of event
        data: Event-specific data payload
        session_id: Optional session ID for room-based broadcast
    """
    from app import socketio
    
    payload = {
        'type': event_type,
        'data': data,
        'timestamp': time.time()
    }
    
    # Emit to session room if provided (more reliable for multi-device)
    if session_id:
        session_room = f'eve_session_{session_id}'
        socketio.emit(event_type, payload, room=session_room, namespace='/')
        print(f"[Eve] Demo Event: {event_type} -> session room {session_room}")
    
    # Also emit to individual user rooms as fallback
    for user_id in participant_ids:
        if user_id:
            room = f'user_{user_id}'
            socketio.emit(event_type, payload, room=room, namespace='/')
    
    print(f"[Eve] Demo Event: {event_type} -> {len([x for x in participant_ids if x])} participants")


def notify_eve_interception(alice_id, bob_id, eve_id, interception_data):
    """
    Send real-time interception notification during Eve demo.
    
    This provides step-by-step visualization of Eve's interception attempt.
    
    Args:
        alice_id: Alice's user ID
        bob_id: Bob's user ID
        eve_id: Eve's user ID
        interception_data: Dict with interception details
    """
    from app import socketio
    
    # Alice sees: her qubit was sent
    if alice_id:
        socketio.emit('eve_demo_qubit_sent', {
            'qubit_index': interception_data.get('index'),
            'bit': interception_data.get('alice_bit'),
            'basis': interception_data.get('alice_basis'),
            'basis_symbol': '⊕' if interception_data.get('alice_basis') == 0 else '⊗',
            'timestamp': time.time()
        }, room=f'user_{alice_id}', namespace='/')
    
    # Eve sees: interception attempt
    if eve_id and interception_data.get('intercepted'):
        socketio.emit('eve_demo_qubit_intercepted', {
            'qubit_index': interception_data.get('index'),
            'eve_basis': interception_data.get('eve_basis'),
            'eve_basis_symbol': '⊕' if interception_data.get('eve_basis') == 0 else '⊗',
            'correct_guess': interception_data.get('correct_guess'),
            'error_induced': interception_data.get('error_induced'),
            'bit_learned': interception_data.get('bit_learned'),
            'timestamp': time.time()
        }, room=f'user_{eve_id}', namespace='/')
    
    # Bob sees: measurement result
    if bob_id:
        socketio.emit('eve_demo_qubit_measured', {
            'qubit_index': interception_data.get('index'),
            'basis': interception_data.get('bob_basis'),
            'basis_symbol': '⊕' if interception_data.get('bob_basis') == 0 else '⊗',
            'measurement': interception_data.get('bob_measurement'),
            'basis_match': interception_data.get('alice_basis') == interception_data.get('bob_basis'),
            'timestamp': time.time()
        }, room=f'user_{bob_id}', namespace='/')


def notify_eve_detection(alice_id, bob_id, eve_id, detection_data):
    """
    Send Eve detection notification when QBER exceeds threshold.
    
    This is the dramatic moment where Alice and Bob discover eavesdropping!
    
    Args:
        alice_id: Alice's user ID
        bob_id: Bob's user ID
        eve_id: Eve's user ID  
        detection_data: Dict with detection results
    """
    from app import socketio
    
    qber = detection_data.get('qber', 0)
    threshold = detection_data.get('threshold', 0.11)
    detected = qber > threshold
    
    # Alice and Bob see: detection alert
    for uid in [alice_id, bob_id]:
        if uid:
            socketio.emit('eve_demo_detection', {
                'eve_detected': detected,
                'qber': qber,
                'qber_percentage': round(qber * 100, 2),
                'threshold': threshold,
                'threshold_percentage': round(threshold * 100, 1),
                'severity': 'critical' if detected else 'safe',
                'message': (
                    'EAVESDROPPING DETECTED! Key exchange aborted.' if detected
                    else 'Channel secure. No eavesdropping detected.'
                ),
                'action': 'ABORT' if detected else 'PROCEED',
                'timestamp': time.time()
            }, room=f'user_{uid}', namespace='/')
    
    # Eve sees: whether she was caught
    if eve_id:
        socketio.emit('eve_demo_caught', {
            'caught': detected,
            'qber_induced': detection_data.get('qber_from_eve', 0),
            'bits_learned': detection_data.get('bits_learned', 0),
            'interception_rate': detection_data.get('interception_rate', 0),
            'message': (
                'You were DETECTED! Alice and Bob aborted the key exchange.' if detected
                else 'You escaped detection... this time. Try intercepting more qubits!'
            ),
            'timestamp': time.time()
        }, room=f'user_{eve_id}', namespace='/')
    
    print(f"[Eve] Detection Alert: detected={detected}, QBER={qber:.2%}")

