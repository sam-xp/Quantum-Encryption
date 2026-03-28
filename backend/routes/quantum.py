# routes/quantum.py
# Quantum telemetry, entropy, and entangled access endpoints

from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity
from sqlalchemy import or_
import base64
import random
from datetime import datetime, timedelta

from models import (
    db,
    User,
    QKDSession,
    QuantumEntropyLog,
    FileShare,
    EntangledAccessSession,
    EveInterceptionSession
)
from quantum_protocols import (
    quantum_enhanced_random,
    BB84Protocol,
    CHSHTest,
    CascadeProtocol,
    PrivacyAmplification,
    SecurityParameterCalculator,
    EntropySource,
    BB84WithEve,
    EveInterceptor
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import os
import hashlib

quantum_bp = Blueprint('quantum', __name__, url_prefix='/api/quantum')


# ============================================================================
# Eve Demo: Authoritative demo state helpers
# ============================================================================


def _eve_demo_default_state(eve_session: EveInterceptionSession):
    return {
        'phase': 'waiting',  # waiting | ready | running | awaiting_actions | completed | aborted
        'current_step': 0,
        'required_actions': [],
        'optional_actions': [],
        'completed_actions': {},  # { action: { user_id, role, timestamp } }
        'message': '',
        'last_updated': datetime.utcnow().isoformat()
    }


def _eve_demo_get_state(eve_session: EveInterceptionSession):
    log = eve_session.get_log() or {}
    state = log.get('demo_state')
    if not isinstance(state, dict):
        state = _eve_demo_default_state(eve_session)
        log['demo_state'] = state
        eve_session.set_log(log)
    # Ensure required keys exist
    for k, v in _eve_demo_default_state(eve_session).items():
        state.setdefault(k, v)
    return state


def _eve_demo_allowed_phases(state: dict):
    """Return a set of allowed phases based on completed actions, or None for all phases."""
    if not isinstance(state, dict):
        return None

    phase = state.get('phase')
    if phase in {'completed', 'aborted'}:
        return None

    required = state.get('required_actions', []) or []
    if not required:
        return None

    completed = state.get('completed_actions', {}) or {}

    has_prepare = 'prepare_qubits' in completed
    has_encrypt = 'encrypt_message' in completed or 'share_message' in completed
    has_transmit = 'transmit_qubits' in completed
    has_measure = 'bob_measure' in completed
    has_reveal = 'reveal_bases' in completed

    # Before Alice prepares qubits, only show setup.
    if not has_prepare:
        return {'setup'}

    # After prepare_qubits, allow preparation phase
    if has_prepare and not has_transmit:
        return {'setup', 'preparation'}

    # After transmit_qubits, allow transmission (and interception if Eve acts)
    if has_transmit and not has_measure:
        return {'setup', 'preparation', 'transmission', 'interception'}

    # After Bob measures, allow measurement phase
    if has_measure and not has_reveal:
        return {'setup', 'preparation', 'transmission', 'interception', 'measurement'}

    # After reveal_bases, allow remaining phases
    return None


def _eve_demo_max_allowed_step(state: dict, timeline) -> int:
    """Compute max allowed timeline position based on allowed phases."""
    if not timeline:
        return 0

    allowed_phases = _eve_demo_allowed_phases(state)
    if allowed_phases is None:
        return len(timeline)

    max_index = -1
    for idx, ev in enumerate(getattr(timeline, 'events', []) or []):
        if getattr(ev, 'phase', None) in allowed_phases:
            max_index = idx

    return max_index + 1 if max_index >= 0 else 0


def _eve_demo_set_state(eve_session: EveInterceptionSession, state: dict):
    log = eve_session.get_log() or {}
    state = state or {}
    state['last_updated'] = datetime.utcnow().isoformat()
    log['demo_state'] = state
    eve_session.set_log(log)


def _eve_demo_build_role_result(eve_session: EveInterceptionSession, role: str):
    """Build the same role-specific result shape used by /status from stored session fields + log."""
    log_data = eve_session.get_log() or {}
    result_log = (log_data.get('result') or {})

    base = {
        'session_id': eve_session.id,
        'qber': eve_session.qber_observed,
        'qber_percentage': round((eve_session.qber_observed or 0) * 100, 2),
        'qber_threshold': 11.0,
        'eve_detected': bool(eve_session.eve_detected),
        'secure': not bool(eve_session.eve_detected),
        'key_length_sifted': result_log.get('key_length_sifted', 128),
        'sifting_rate': round((result_log.get('sifting_rate', 0.5)) * 100, 1),
        'role': role,
        'timestamp': datetime.utcnow().isoformat(),
        'eve_stats': {
            'qubits_intercepted': eve_session.qubits_intercepted,
            'correct_basis_guesses': eve_session.correct_basis_guesses,
            'errors_induced': eve_session.errors_induced,
            'bits_learned': eve_session.bits_learned
        },
        # Advanced features
        'is_decoy_sample': result_log.get('is_decoy_sample', []),
        'decoy_mode': result_log.get('decoy_mode', False),
        'decoy_qber': result_log.get('decoy_qber', 0.0),
        'privacy_amplification': result_log.get('privacy_amplification', False),
        'amplification_stats': result_log.get('amplification_stats', {})
    }

    if role == 'alice':
        base['your_bits_sample'] = result_log.get('alice_bits_sample', [])
        base['your_bases_sample'] = result_log.get('alice_bases_sample', [])
        
        # Educational: Provide Bob's data for post-session analysis
        base['bob_measurements_sample'] = result_log.get('bob_measurements_sample', [])
        base['bob_bases_sample'] = result_log.get('bob_bases_sample', [])
        base['sifted_key_sample'] = result_log.get('sifted_key_sample', [])
        
    elif role == 'bob':
        base['your_measurements_sample'] = result_log.get('bob_measurements_sample', [])
        base['your_bases_sample'] = result_log.get('bob_bases_sample', [])
        
        # Educational: Provide Alice's data for post-session analysis
        base['alice_bits_sample'] = result_log.get('alice_bits_sample', [])
        base['alice_bases_sample'] = result_log.get('alice_bases_sample', [])
        base['sifted_key_sample'] = result_log.get('sifted_key_sample', [])
        
    else:
        base['eve_actions'] = result_log.get('eve_actions_sample', [])
        base['eve_stats'] = base.get('eve_stats', {})
        
        # Educational: Provide Truth data for Eve to see why she was detected
        base['alice_bits_sample'] = result_log.get('alice_bits_sample', [])
        base['alice_bases_sample'] = result_log.get('alice_bases_sample', [])
        base['bob_measurements_sample'] = result_log.get('bob_measurements_sample', [])

    return base


def _eve_demo_build_state_for_user(eve_session: EveInterceptionSession, user_id: int):
    # Determine user's role
    if user_id == eve_session.alice_user_id:
        role = 'alice'
    elif user_id == eve_session.bob_user_id:
        role = 'bob'
    else:
        role = 'eve'

    state = _eve_demo_get_state(eve_session)

    payload = {
        'session_id': eve_session.id,
        'status': eve_session.status,
        'phase': state.get('phase', eve_session.status),
        'current_step': int(state.get('current_step', 0) or 0),
        'required_actions': state.get('required_actions', []) or [],
        'optional_actions': state.get('optional_actions', []) or [],
        'completed_actions': state.get('completed_actions', {}) or {},
        'message': state.get('message', '') or '',
        'your_role': role,
        'last_updated': state.get('last_updated')
    }

    # Only include result if completed
    if eve_session.status == 'completed' and eve_session.qber_observed is not None:
        payload['result'] = _eve_demo_build_role_result(eve_session, role)

    return payload


def _eve_demo_emit_state(eve_session: EveInterceptionSession):
    """Emit authoritative eve_demo_state to session room and per-user rooms."""
    try:
        from app import socketio
        session_room = f'eve_session_{eve_session.id}'
        # Emit a generic session-room payload (no role-specific samples)
        from uuid import uuid4
        state = _eve_demo_get_state(eve_session)
        emit_id = str(uuid4())
        generic = {
            'emit_id': emit_id,
            'session_id': eve_session.id,
            'status': eve_session.status,
            'phase': state.get('phase', eve_session.status),
            'current_step': int(state.get('current_step', 0) or 0),
            'required_actions': state.get('required_actions', []) or [],
            'optional_actions': state.get('optional_actions', []) or [],
            'completed_actions': state.get('completed_actions', {}) or {},
            'message': state.get('message', '') or '',
            'last_updated': state.get('last_updated')
        }
        
        # Include a generic result if session is completed (for clients not receiving per-user state)
        if eve_session.status == 'completed' and eve_session.qber_observed is not None:
            generic['result'] = {
                'qber': eve_session.qber_observed,
                'qber_percentage': round((eve_session.qber_observed or 0) * 100, 2),
                'qber_threshold': 11.0,
                'eve_detected': bool(eve_session.eve_detected),
                'secure': not bool(eve_session.eve_detected),
                'key_length_sifted': 128,
                'eve_stats': {
                    'qubits_intercepted': eve_session.qubits_intercepted,
                    'correct_basis_guesses': eve_session.correct_basis_guesses,
                    'errors_induced': eve_session.errors_induced,
                    'bits_learned': eve_session.bits_learned
                }
            }
        
        socketio.emit('eve_demo_state', generic, room=session_room, namespace='/')
        print(f"[Emit] eve_demo_state emitted emit_id={emit_id} to session room {session_room}")
        try:
            print(f"[Emit] Emitted eve_demo_state to session room: {session_room}")
            # Broadcast a diagnostic so test clients can observe the state emission
            diag = {
                'session_id': eve_session.id,
                'current_step': generic.get('current_step'),
                'phase': generic.get('phase'),
                'note': 'eve_demo_state_emitted'
            }
            try:
                socketio.emit('demo_diagnostic', diag, namespace='/')
            except Exception:
                pass
        except Exception:
            pass

        # Also emit per-user state and fallback direct-to-SID
        try:
            from utils.websocket_events import connected_users
        except Exception:
            connected_users = {}

        for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id]:
            if uid:
                try:
                    per_user_state = _eve_demo_build_state_for_user(eve_session, int(uid))
                    per_user_state['emit_id'] = str(uuid4())
                    socketio.emit('eve_demo_state', per_user_state, room=f'user_{uid}', namespace='/')
                    print(f"[Emit] Emitted eve_demo_state to user_{uid} emit_id={per_user_state['emit_id']}")
                    # Fallback: direct to SID
                    try:
                        sid = connected_users.get(int(uid))
                        if sid:
                            socketio.emit('eve_demo_state', per_user_state, to=sid, namespace='/')
                            print(f"[Emit] Emitted eve_demo_state direct-to-sid {sid} for user_{uid} emit_id={per_user_state['emit_id']}")
                    except Exception:
                        pass
                except Exception:
                    pass
    except Exception as e:
        current_app.logger.warning(f"Eve demo state emit failed: {e}")


@quantum_bp.route('/qkd/telemetry', methods=['GET'])
@jwt_required()
def qkd_telemetry():
    """Return recent QKD telemetry for the authenticated user"""
    user_id = int(get_jwt_identity())

    limit = int(request.args.get('limit', 20))
    limit = max(5, min(limit, 50))

    sessions = QKDSession.query.filter(
        or_(
            QKDSession.sender_id == user_id,
            QKDSession.recipient_id == user_id
        )
    ).order_by(QKDSession.created_at.desc()).limit(limit).all()

    if not sessions:
        return jsonify({
            'summary': {
                'total_sessions': 0,
                'average_error_rate': 0.0,
                'average_sifting_rate': 0.0,
                'high_security_sessions': 0,
                'variants': {}
            },
            'sessions': []
        }), 200

    error_rates = [s.error_rate for s in sessions if s.error_rate is not None]
    sifting_rates = [s.sifting_rate for s in sessions if s.sifting_rate is not None]
    high_security = [s for s in sessions if (s.security_level or '').lower() == 'high']

    variant_counts = {}
    for session in sessions:
        key = (session.variant or 'bb84').lower()
        variant_counts[key] = variant_counts.get(key, 0) + 1

    summary = {
        'total_sessions': len(sessions),
        'average_error_rate': sum(error_rates) / len(error_rates) if error_rates else 0.0,
        'average_sifting_rate': sum(sifting_rates) / len(sifting_rates) if sifting_rates else 0.0,
        'high_security_sessions': len(high_security),
        'variants': variant_counts
    }

    return jsonify({
        'summary': summary,
        'sessions': [session.to_dict() for session in sessions]
    }), 200


def _score_qkd_session(session):
    """Return severity score and reason for a telemetry session"""
    if session.error_rate is None:
        return None

    qber = session.error_rate or 0.0
    channel_noise = session.channel_noise or 0.0

    if qber >= 0.10:
        return ('critical', f'QBER {qber:.2%} exceeds acceptable limit (possible interception)')
    if qber >= 0.07:
        return ('warning', f'QBER {qber:.2%} elevated. Investigate channel noise ({channel_noise:.2%}).')
    if channel_noise >= 0.12:
        return ('info', f'Channel noise high at {channel_noise:.2%}. Monitor link stability.')
    return None


def _score_entanglement(session):
    now = datetime.utcnow()
    if session.status in {'pending', 'awaiting_sender', 'awaiting_recipient'}:
        elapsed = now - (session.created_at or now)
        if elapsed > timedelta(hours=6):
            return ('warning', f'Entangled lock pending for {elapsed.total_seconds()/3600:.1f}h. Confirm with counterpart.')
    if session.status == 'revoked_by_owner':
        return ('info', 'Entangled session revoked by owner.')
    if session.status == 'cancelled_by_recipient':
        return ('info', 'Recipient cancelled entangled session.')
    return None


@quantum_bp.route('/integrity', methods=['GET'])
@jwt_required()
def quantum_integrity():
    """Evaluate recent quantum activity for anomalies"""
    user_id = int(get_jwt_identity())
    limit = int(request.args.get('limit', 25))
    limit = max(10, min(limit, 100))

    sessions = QKDSession.query.filter(
        or_(QKDSession.sender_id == user_id, QKDSession.recipient_id == user_id)
    ).order_by(QKDSession.created_at.desc()).limit(limit).all()

    entangled_sessions = EntangledAccessSession.query.filter(
        or_(
            EntangledAccessSession.sender_id == user_id,
            EntangledAccessSession.recipient_id == user_id
        )
    ).order_by(EntangledAccessSession.created_at.desc()).limit(20).all()

    alerts = []

    for session in sessions:
        score = _score_qkd_session(session)
        if score:
            severity, reason = score
            alerts.append({
                'type': 'qkd',
                'severity': severity,
                'reason': reason,
                'session_id': session.id,
                'timestamp': session.created_at.isoformat() if session.created_at else None,
                'variant': session.variant,
                'share_id': session.share_id,
                'original_file_id': session.original_file_id
            })

    for ent_session in entangled_sessions:
        score = _score_entanglement(ent_session)
        if score:
            severity, reason = score
            alerts.append({
                'type': 'entanglement',
                'severity': severity,
                'reason': reason,
                'session_id': ent_session.id,
                'status': ent_session.status,
                'timestamp': ent_session.created_at.isoformat() if ent_session.created_at else None,
                'share_id': ent_session.share_id
            })

    severity_order = {'critical': 3, 'warning': 2, 'info': 1}
    alerts.sort(key=lambda a: severity_order.get(a['severity'], 0), reverse=True)

    summary = {
        'total_alerts': len(alerts),
        'critical': sum(1 for a in alerts if a['severity'] == 'critical'),
        'warning': sum(1 for a in alerts if a['severity'] == 'warning'),
        'info': sum(1 for a in alerts if a['severity'] == 'info'),
        'evaluated_sessions': len(sessions),
        'evaluated_entanglement': len(entangled_sessions)
    }

    return jsonify({'summary': summary, 'alerts': alerts}), 200


@quantum_bp.route('/entropy', methods=['POST'])
@jwt_required()
def request_entropy():
    """Generate quantum-enhanced random bytes and log the request"""
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}

    length = payload.get('length', 32)
    try:
        length = int(length)
    except (TypeError, ValueError):
        length = 32

    length = max(1, min(length, 1024))

    raw_bytes = quantum_enhanced_random(length)
    sample_b64 = base64.b64encode(raw_bytes).decode('ascii')

    entropy_log = QuantumEntropyLog(
        user_id=user_id,
        length=length,
        entropy_bits=length * 8,
        sample_b64=sample_b64
    )
    entropy_log.set_metadata({
        'requested_length': length,
        'client_note': payload.get('note'),
        'client_ip': request.remote_addr
    })

    db.session.add(entropy_log)
    db.session.commit()

    return jsonify({
        'length': length,
        'entropy_bits': length * 8,
        'sample_b64': sample_b64,
        'log_id': entropy_log.id
    }), 201


def _get_entangled_session(share_id):
    share = FileShare.query.get(share_id)
    if not share:
        return None, None
    return share, share.entangled_session


@quantum_bp.route('/entanglement/<int:share_id>', methods=['GET'])
@jwt_required()
def get_entanglement_status(share_id):
    """Fetch entangled access session data"""
    user_id = int(get_jwt_identity())
    share, entangled_session = _get_entangled_session(share_id)

    if not share or not entangled_session:
        return jsonify({'error': 'Entangled access session not found'}), 404

    if user_id not in {share.sender_id, share.recipient_id}:
        return jsonify({'error': 'Unauthorized'}), 403

    actor_role = 'sender' if user_id == share.sender_id else 'recipient'

    return jsonify({
        'share_id': share.id,
        'status': share.status,
        'actor_role': actor_role,
        'entanglement': entangled_session.to_dict()
    }), 200


@quantum_bp.route('/entanglement/<int:share_id>/confirm', methods=['POST'])
@jwt_required()
def confirm_entanglement(share_id):
    """Confirm Bell-pair measurement for sender or recipient"""
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    measurement = payload.get('measurement')

    share, entangled_session = _get_entangled_session(share_id)

    if not share or not entangled_session:
        return jsonify({'error': 'Entangled access session not found'}), 404

    if user_id not in {share.sender_id, share.recipient_id}:
        return jsonify({'error': 'Unauthorized'}), 403

    measurement_bit = measurement
    if measurement_bit not in {0, 1}:
        measurement_bit = random.randint(0, 1)

    metadata = entangled_session.get_metadata()
    measurement_log = metadata.get('measurement_log', [])
    now_ts = datetime.utcnow().isoformat()

    actor_role = 'sender' if user_id == share.sender_id else 'recipient'

    measurement_log.append({
        'user_id': user_id,
        'role': actor_role,
        'measurement': measurement_bit,
        'timestamp': now_ts
    })

    if actor_role == 'sender' and not entangled_session.sender_confirmed_at:
        entangled_session.sender_confirmed_at = datetime.utcnow()
    elif actor_role == 'recipient' and not entangled_session.recipient_confirmed_at:
        entangled_session.recipient_confirmed_at = datetime.utcnow()

    metadata['measurement_log'] = measurement_log
    entangled_session.set_metadata(metadata)

    if entangled_session.sender_confirmed_at and entangled_session.recipient_confirmed_at:
        entangled_session.status = 'complete'
        entangled_session.unlocked_at = datetime.utcnow()
        share.status = 'pending'

        share_metadata = share.get_metadata() or {}
        share_metadata['entangled_access'] = True
        share_metadata['entanglement_unlocked_at'] = entangled_session.unlocked_at.isoformat()
        share_metadata['entanglement_measurements'] = measurement_log
        share.set_metadata(share_metadata)
    else:
        if entangled_session.sender_confirmed_at and not entangled_session.recipient_confirmed_at:
            entangled_session.status = 'awaiting_recipient'
        elif entangled_session.recipient_confirmed_at and not entangled_session.sender_confirmed_at:
            entangled_session.status = 'awaiting_sender'

    db.session.commit()

    try:
        from app import socketio
        socketio.emit(
            'entanglement_updated',
            {
                'share_id': share.id,
                'status': share.status,
                'entanglement': entangled_session.to_dict()
            },
            room=f'user_{share.sender_id}',
            namespace='/'
        )
        socketio.emit(
            'entanglement_updated',
            {
                'share_id': share.id,
                'status': share.status,
                'entanglement': entangled_session.to_dict()
            },
            room=f'user_{share.recipient_id}',
            namespace='/'
        )
    except Exception as notify_error:
        current_app.logger.error(f"Entanglement socket notification failed: {notify_error}")

    return jsonify({
        'share_id': share.id,
        'status': share.status,
        'actor_role': actor_role,
        'entanglement': entangled_session.to_dict()
    }), 200


# ============================================================================
# Advanced Quantum Features
# ============================================================================

@quantum_bp.route('/chsh-test', methods=['POST'])
@jwt_required()
def run_chsh_test():
    """
    Run a CHSH Bell inequality test to verify quantum entanglement.
    
    Classical bound: S ≤ 2
    Quantum (Tsirelson) bound: S ≤ 2√2 ≈ 2.828
    
    A violation of S > 2 confirms genuine quantum entanglement.
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    trials = payload.get('trials', 500)
    trials = max(100, min(trials, 2000))  # Limit for performance
    
    try:
        chsh = CHSHTest(num_trials=trials)
        result = chsh.run_test()
        
        # Log the test
        entropy_log = QuantumEntropyLog(
            user_id=user_id,
            length=0,  # No key generated
            entropy_bits=0,
            sample_b64=''
        )
        entropy_log.set_metadata({
            'type': 'chsh_test',
            'result': {
                'S': result['S'],
                'violation': result['violation'],
                'trials': trials
            }
        })
        db.session.add(entropy_log)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'test': 'CHSH Bell Inequality',
            'trials_per_setting': trials,
            'S_value': round(result['S'], 4),
            'S_absolute': round(result['S_abs'], 4),
            'classical_bound': 2.0,
            'quantum_bound': round(result['quantum_bound'], 4),
            'violation': bool(result['violation']),
            'violation_significance': round(result['violation_significance'] * 100, 2),
            'entanglement_verified': bool(result['entanglement_verified']),
            'correlations': {k: round(v, 4) for k, v in result['correlations'].items()},
            'interpretation': (
                'Quantum entanglement CONFIRMED - Bell inequality violated'
                if result['violation']
                else 'Bell inequality NOT violated - check entanglement source'
            )
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"CHSH test failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/action', methods=['POST'])
@jwt_required()
def post_eve_demo_action(session_id):
    """Accept a manual action from a participant and broadcast to all session observers.

    This endpoint is lightweight: it records the action in the session log and emits
    an `eve_demo_action` WebSocket event to the session room and individual user rooms.
    Frontend listeners should react by fetching the latest session status or updating UI.
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    action = payload.get('action')
    data = payload.get('data', {})

    eve_session = EveInterceptionSession.query.get(session_id)
    if not eve_session:
        return jsonify({'error': 'Session not found'}), 404

    # Verify user is a participant
    if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id}:
        return jsonify({'error': 'Unauthorized - not a participant'}), 403

    # Determine role
    if user_id == eve_session.alice_user_id:
        role = 'alice'
    elif user_id == eve_session.bob_user_id:
        role = 'bob'
    else:
        role = 'eve'

    try:
        # Append to session log
        log_data = eve_session.get_log()
        actions = log_data.get('actions', [])
        entry = {
            'user_id': user_id,
            'role': role,
            'action': action,
            'data': data,
            'timestamp': datetime.utcnow().isoformat()
        }
        actions.append(entry)
        log_data['actions'] = actions

        # Update authoritative demo_state
        state = _eve_demo_get_state(eve_session)
        completed = state.get('completed_actions', {}) or {}
        completed[action] = {
            'user_id': user_id,
            'role': role,
            'timestamp': entry['timestamp']
        }
        state['completed_actions'] = completed

        # Capture latest shared message in state
        if action in {'share_message', 'encrypt_message'} and isinstance(data, dict) and data.get('message'):
            state['message'] = data.get('message')
        
        # Handle file share - store file info as message in [FILE]:filename:url format
        if action == 'share_file' and isinstance(data, dict) and data.get('filename'):
            file_id = data.get('file_id')
            filename = data.get('filename')
            state['message'] = f'[FILE]:{filename}:/api/files/download/{file_id}'
            state['file_info'] = {
                'file_id': file_id,
                'filename': filename,
                'recipient': data.get('recipient'),
                'plaintext_preview': data.get('plaintext_preview'),
                'ciphertext_preview': data.get('ciphertext_preview')
            }

        # Backward-compat: if share_message is used, also mark encrypt_message completed
        if action == 'share_message' and 'encrypt_message' not in completed:
            completed['encrypt_message'] = {
                'user_id': user_id,
                'role': role,
                'timestamp': entry['timestamp']
            }
        
        # Same for share_file - it also counts as encrypting a message
        if action == 'share_file' and 'encrypt_message' not in completed:
            completed['encrypt_message'] = {
                'user_id': user_id,
                'role': role,
                'timestamp': entry['timestamp']
            }

        # CRITICAL: Handle Eve's interception - re-run simulation with Eve enabled
        if action == 'eve_intercept' and role == 'eve':
            interception_rate = data.get('interception_rate', 0.5)
            interception_rate = max(0.0, min(1.0, float(interception_rate)))
            eve_session.interception_rate = interception_rate
            
            print(f"[Eve] Eve intercepts! Rate: {interception_rate}")
            
            # Re-run the simulation with Eve enabled
            # Get stored config from log
            use_decoy_states = log_data.get('result', {}).get('decoy_mode', False)
            privacy_amp = log_data.get('result', {}).get('privacy_amplification', False)
            key_length = log_data.get('result', {}).get('key_length_sifted', 256) * 2  # Approx requested
            channel_noise = 0.02  # Default
            
            bb84_eve = BB84WithEve(
                key_length=key_length,
                channel_noise=channel_noise,
                eve_enabled=True,
                eve_interception_rate=interception_rate,
                use_decoy_states=use_decoy_states,
                privacy_amplification=privacy_amp
            )
            
            result = bb84_eve.run_simulation()
            
            print(f"[Sim] Simulation re-run with Eve interception!")
            print(f"   New QBER: {result['qber']:.4f}")
            print(f"   Eve Detected: {result['eve_detected']}")
            
            # Update session with new results
            eve_session.qubits_intercepted = result['eve_stats']['qubits_intercepted'] if 'eve_stats' in result else 0
            eve_session.qubits_total = result['bits_transmitted']
            eve_session.correct_basis_guesses = result['eve_stats']['correct_basis_guesses'] if 'eve_stats' in result else 0
            eve_session.errors_induced = result['eve_stats']['errors_induced'] if 'eve_stats' in result else 0
            eve_session.bits_learned = result['eve_stats']['bits_learned'] if 'eve_stats' in result else 0
            eve_session.qber_observed = result['qber']
            eve_session.qber_from_eve = result['eve_analysis']['expected_qber_increase'] if 'eve_analysis' in result else 0
            eve_session.eve_detected = result['eve_detected']
            eve_session.detection_confidence = result['eve_analysis']['detection_probability'] if 'eve_analysis' in result else 0
            
            # Update stored result
            log_data['result'] = {
                'alice_bits_sample': result['alice_bits_sample'],
                'alice_bases_sample': result['alice_bases_sample'],
                'bob_bases_sample': result['bob_bases_sample'],
                'bob_measurements_sample': result['bob_measurements_sample'],
                'sifted_key_sample': result['sifted_key_sample'],
                'eve_actions_sample': result.get('eve_actions_sample', []),
                'key_length_sifted': result['key_length_sifted'],
                'sifting_rate': result['sifting_rate'],
                'is_decoy_sample': result.get('is_decoy_sample', []),
                'decoy_mode': result.get('decoy_mode', False),
                'decoy_qber': result.get('decoy_qber', 0.0),
                'privacy_amplification': result.get('privacy_amplification', False),
                'amplification_stats': result.get('amplification_stats', {})
            }
            log_data['simulation_ready'] = True

        # If simulation is ready and all required actions are done, finalize session
        required = state.get('required_actions', []) or []
        simulation_ready = bool(log_data.get('simulation_ready'))
        all_required_done = bool(required) and all(a in completed for a in required)
        if simulation_ready and all_required_done:
            eve_session.status = 'completed'
            eve_session.completed_at = datetime.utcnow()
            state['phase'] = 'completed'
            state['current_step'] = 5
        else:
            # Keep awaiting actions
            if eve_session.status == 'active':
                state['phase'] = state.get('phase') or 'awaiting_actions'

        # IMPORTANT: Persist demo_state into the same interception_log payload.
        # Do NOT call eve_session.set_log(log_data) after _eve_demo_set_state(...) because
        # that would overwrite demo_state and break multi-step completion across calls.
        state['last_updated'] = datetime.utcnow().isoformat()
        log_data['demo_state'] = state
        eve_session.set_log(log_data)
        db.session.commit()

        # Emit authoritative state update
        _eve_demo_emit_state(eve_session)

        # Notify participants via WebSocket
        from app import socketio
        session_room = f'eve_session_{eve_session.id}'
        emit_payload = {
            'session_id': eve_session.id,
            'user_id': user_id,
            'role': role,
            'action': action,
            'data': data,
            'timestamp': datetime.utcnow().isoformat()
        }

        # Emit to session and individual user rooms
        socketio.emit('eve_demo_action', emit_payload, room=session_room, namespace='/')
        for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id]:
            if uid:
                socketio.emit('eve_demo_action', emit_payload, room=f'user_{uid}', namespace='/')

        return jsonify({'success': True, 'action': action, 'status': eve_session.status}), 200
    except Exception as e:
        current_app.logger.error(f'Failed to post eve demo action: {e}')
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/qkd/generate-full', methods=['POST'])
@jwt_required()
def generate_full_qkd_key():
    """
    Generate a QKD key with full post-processing pipeline:
    1. BB84 raw key generation (with optional decoy states)
    2. Cascade error correction
    3. Privacy amplification
    4. Security parameter calculation
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    key_length = payload.get('key_length', 256)
    key_length = max(64, min(key_length, 1024))
    
    use_decoy = payload.get('use_decoy', True)
    apply_ec = payload.get('error_correction', True)
    apply_pa = payload.get('privacy_amplification', True)
    channel_noise = payload.get('channel_noise', 0.0)
    channel_noise = max(0.0, min(channel_noise, 0.15))
    
    try:
        # QBER alert callback for real-time WebSocket notification
        def qber_alert(qber):
            try:
                from app import socketio
                socketio.emit(
                    'qber_alert',
                    {
                        'user_id': user_id,
                        'qber': qber,
                        'threshold': 0.11,
                        'severity': 'critical' if qber >= 0.11 else 'warning',
                        'message': f'QBER {qber:.2%} exceeds security threshold!',
                        'timestamp': datetime.utcnow().isoformat()
                    },
                    room=f'user_{user_id}',
                    namespace='/'
                )
            except Exception as e:
                current_app.logger.warning(f"QBER alert emission failed: {e}")
        
        bb84 = BB84Protocol(
            key_length=key_length,
            channel_noise=channel_noise,
            use_decoy=use_decoy
        )
        
        key_bytes, metadata = bb84.generate_qkd_key_full(
            apply_error_correction=apply_ec,
            apply_privacy_amplification=apply_pa,
            qber_callback=qber_alert
        )
        
        # Log the QKD session
        qkd_session = QKDSession(
            sender_id=user_id,
            recipient_id=user_id,  # Self-generation
            variant='bb84_full' + ('_decoy' if use_decoy else ''),
            error_rate=metadata['qber'],
            sifting_rate=metadata['sifting_rate'],
            channel_noise=channel_noise,
            security_level=metadata['security_level']
        )
        qkd_session.set_telemetry({
            'full_pipeline': True,
            'key_length_final': metadata['key_length_final'],
            'error_correction': metadata.get('error_correction'),
            'privacy_amplification': metadata.get('privacy_amplification'),
            'security': metadata.get('security')
        })
        db.session.add(qkd_session)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'key_b64': base64.b64encode(key_bytes).decode('ascii'),
            'key_length_bits': metadata['key_length_final'],
            'protocol': metadata['protocol'],
            'qber': round(metadata['qber'], 4),
            'secure': metadata['secure'],
            'security_level': metadata['security_level'],
            'error_correction': metadata.get('error_correction'),
            'privacy_amplification': metadata.get('privacy_amplification'),
            'security_parameters': {
                k: (round(v, 6) if isinstance(v, float) else v)
                for k, v in metadata.get('security', {}).items()
            },
            'session_id': qkd_session.id
        }), 201
        
    except Exception as e:
        current_app.logger.error(f"Full QKD generation failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/security-analysis', methods=['POST'])
@jwt_required()
def calculate_security_parameters():
    """
    Calculate composable security parameters for a QKD session.
    
    Accepts observed parameters and returns formal security bounds.
    """
    payload = request.get_json(silent=True) or {}
    
    key_length = payload.get('key_length', 256)
    qber = payload.get('qber', 0.05)
    leaked_bits = payload.get('leaked_bits', 0)
    final_key_length = payload.get('final_key_length', key_length)
    
    try:
        result = SecurityParameterCalculator.calculate_epsilon(
            key_length=int(key_length),
            qber=float(qber),
            leaked_bits=int(leaked_bits),
            final_key_length=int(final_key_length)
        )
        
        return jsonify({
            'success': True,
            'epsilon': result['epsilon'],
            'epsilon_log10': round(result['epsilon_log10'], 2),
            'security_level': result['security_level'],
            'secure_key_rate': round(result['secure_key_rate'], 4),
            'binary_entropy_qber': round(result['binary_entropy_qber'], 4),
            'min_recommended_length': result['min_recommended_length'],
            'is_secure': result['is_secure'],
            'interpretation': (
                f"Security parameter ε = {result['epsilon']:.2e} provides "
                f"{result['security_level']} security level"
            )
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Security analysis failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/entropy/qrng', methods=['POST'])
@jwt_required()
def quantum_random_bytes():
    """
    Generate quantum random bytes using the configured entropy source.
    
    Supports multiple backends:
    - qiskit: Quantum circuit simulation (default)
    - system: OS-level entropy (fallback)
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    length = payload.get('length', 32)
    length = max(1, min(length, 1024))
    
    backend = payload.get('backend', 'qiskit')
    if backend not in {'qiskit', 'system'}:
        backend = 'qiskit'
    
    try:
        entropy_source = EntropySource(backend=backend)
        random_bytes = entropy_source.get_random_bytes(length)
        
        sample_b64 = base64.b64encode(random_bytes).decode('ascii')
        
        # Log
        entropy_log = QuantumEntropyLog(
            user_id=user_id,
            length=length,
            entropy_bits=length * 8,
            sample_b64=sample_b64
        )
        entropy_log.set_metadata({
            'backend': backend,
            'requested_length': length
        })
        db.session.add(entropy_log)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'length': length,
            'entropy_bits': length * 8,
            'backend': backend,
            'data_b64': sample_b64,
            'log_id': entropy_log.id
        }), 201
        
    except Exception as e:
        current_app.logger.error(f"QRNG failed: {e}")
        return jsonify({'error': str(e)}), 500


# ============================================================================
# Eve (Eavesdropper) Simulation Endpoints
# ============================================================================

@quantum_bp.route('/eve/simulate', methods=['POST'])
@jwt_required()
def simulate_eve_attack():
    """
    Run a BB84 simulation with Eve (eavesdropper) interception.
    
    This endpoint demonstrates:
    1. How Eve's interception affects QBER
    2. How QBER > 11% reveals eavesdropping
    3. The fundamental security of quantum key distribution
    
    Request body:
    {
        "key_length": 256,           // Desired key length
        "interception_rate": 0.5,    // 0.0 - 1.0, fraction of qubits Eve intercepts
        "channel_noise": 0.0         // 0.0 - 0.15, natural channel noise
    }
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    key_length = payload.get('key_length', 256)
    key_length = max(64, min(key_length, 512))
    
    interception_rate = payload.get('interception_rate', 0.5)
    interception_rate = max(0.0, min(1.0, float(interception_rate)))
    
    channel_noise = payload.get('channel_noise', 0.0)
    channel_noise = max(0.0, min(0.15, float(channel_noise)))
    
    try:
        # Run BB84 with Eve
        bb84_eve = BB84WithEve(
            key_length=key_length,
            channel_noise=channel_noise,
            eve_enabled=True,
            eve_interception_rate=interception_rate
        )
        
        result = bb84_eve.run_simulation()
        
        # Store the simulation in database
        eve_session = EveInterceptionSession(
            eve_user_id=user_id,
            interception_rate=interception_rate,
            mode='simulated',
            qubits_intercepted=result['eve_stats']['qubits_intercepted'] if 'eve_stats' in result else 0,
            qubits_total=result['bits_transmitted'],
            correct_basis_guesses=result['eve_stats']['correct_basis_guesses'] if 'eve_stats' in result else 0,
            errors_induced=result['eve_stats']['errors_induced'] if 'eve_stats' in result else 0,
            bits_learned=result['eve_stats']['bits_learned'] if 'eve_stats' in result else 0,
            qber_observed=result['qber'],
            qber_from_eve=result['eve_analysis']['expected_qber_increase'] if 'eve_analysis' in result else 0,
            eve_detected=result['eve_detected'],
            detection_confidence=result['eve_analysis']['detection_probability'] if 'eve_analysis' in result else 0,
            status='completed',
            completed_at=datetime.utcnow()
        )
        eve_session.set_log({
            'alice_bits_sample': result['alice_bits_sample'],
            'alice_bases_sample': result['alice_bases_sample'],
            'bob_bases_sample': result['bob_bases_sample'],
            'sifted_key_sample': result['sifted_key_sample'],
            'eve_actions_sample': result.get('eve_actions_sample', [])
        })
        db.session.add(eve_session)
        db.session.commit()
        
        # Emit WebSocket event for real-time UI updates
        try:
            from app import socketio
            socketio.emit(
                'eve_simulation_complete',
                {
                    'session_id': eve_session.id,
                    'eve_detected': result['eve_detected'],
                    'qber': result['qber'],
                    'interception_rate': interception_rate,
                    'timestamp': datetime.utcnow().isoformat()
                },
                room=f'user_{user_id}',
                namespace='/'
            )
        except Exception as e:
            current_app.logger.warning(f"Eve simulation WebSocket emit failed: {e}")
        
        return jsonify({
            'success': True,
            'session_id': eve_session.id,
            
            # Protocol info
            'protocol': result['protocol'],
            'key_length_requested': result['key_length_requested'],
            'key_length_sifted': result['key_length_sifted'],
            'sifting_rate': round(result['sifting_rate'], 4),
            
            # QBER Analysis
            'qber': round(result['qber'], 4),
            'qber_percentage': result['qber_percentage'],
            'qber_threshold': result['qber_threshold'],
            'qber_threshold_percentage': round(result['qber_threshold'] * 100, 1),
            'errors_detected': result['errors_detected'],
            
            # Security Status
            'secure': result['secure'],
            'eve_detected': result['eve_detected'],
            'channel_noise': result['channel_noise'],
            
            # Eve-specific results
            'eve_interception_rate': interception_rate,
            'eve_stats': result.get('eve_stats', {}),
            'eve_analysis': result.get('eve_analysis', {}),
            
            # Sample data for visualization
            'visualization': {
                'alice_bits': result['alice_bits_sample'],
                'alice_bases': result['alice_bases_sample'],
                'bob_bases': result['bob_bases_sample'],
                'bob_measurements': result['bob_measurements_sample'],
                'sifted_key': result['sifted_key_sample'],
                'eve_actions': result.get('eve_actions_sample', [])
            },
            
            # Interpretation
            'interpretation': _get_eve_interpretation(result)
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Eve simulation failed: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/history', methods=['GET'])
@jwt_required()
def get_eve_history():
    """Get user's Eve simulation history"""
    user_id = int(get_jwt_identity())
    limit = int(request.args.get('limit', 20))
    limit = max(5, min(limit, 50))
    
    sessions = EveInterceptionSession.query.filter(
        EveInterceptionSession.eve_user_id == user_id
    ).order_by(EveInterceptionSession.created_at.desc()).limit(limit).all()
    
    return jsonify({
        'success': True,
        'count': len(sessions),
        'sessions': [s.to_dict() for s in sessions]
    }), 200


# ============================================================================
# Enhanced Step-by-Step Simulation for Interactive Demo
# ============================================================================

@quantum_bp.route('/eve/simulate-detailed', methods=['POST'])
@jwt_required()
def simulate_eve_detailed():
    """
    Run a detailed BB84 simulation with per-qubit data for visualization.
    
    Returns step-by-step transmission data showing exactly what happens
    to each qubit as it travels from Alice to Bob (with optional Eve interception).
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    num_qubits = payload.get('num_qubits', 20)
    num_qubits = max(8, min(50, num_qubits))
    
    interception_rate = payload.get('interception_rate', 0.5)
    interception_rate = max(0.0, min(1.0, float(interception_rate)))
    
    eve_enabled = payload.get('eve_enabled', True)
    channel_noise = payload.get('channel_noise', 0.0)
    channel_noise = max(0.0, min(0.15, float(channel_noise)))
    
    try:
        # Generate Alice's random bits and bases
        alice_bits = [random.randint(0, 1) for _ in range(num_qubits)]
        alice_bases = [random.randint(0, 1) for _ in range(num_qubits)]
        
        # Bob's random measurement bases
        bob_bases = [random.randint(0, 1) for _ in range(num_qubits)]
        
        # Initialize Eve if enabled
        eve = EveInterceptor(interception_rate) if eve_enabled else None
        
        # Detailed transmission log
        transmission_log = []
        
        for i in range(num_qubits):
            step = {
                'index': i,
                'alice_bit': alice_bits[i],
                'alice_basis': alice_bases[i],
                'bob_basis': bob_bases[i],
                'bases_match': alice_bases[i] == bob_bases[i],
                'eve_intercepted': False,
                'eve_basis': None,
                'eve_correct_basis': False,
                'error_induced': False,
                'transmitted_bit': alice_bits[i],
                'bob_result': None
            }
            
            # Eve interception
            if eve and eve_enabled:
                bit_after_eve, eve_measured, eve_basis, error_induced = eve.intercept_qubit(
                    alice_bits[i], alice_bases[i]
                )
                step['transmitted_bit'] = bit_after_eve
                step['eve_intercepted'] = eve_measured
                step['eve_basis'] = eve_basis
                step['eve_correct_basis'] = eve_basis == alice_bases[i] if eve_measured else False
                step['error_induced'] = error_induced
            
            # Bob's measurement
            if alice_bases[i] == bob_bases[i]:
                # Same basis - should get transmitted bit (with possible noise)
                if random.random() < channel_noise:
                    step['bob_result'] = 1 - step['transmitted_bit']
                else:
                    step['bob_result'] = step['transmitted_bit']
            else:
                # Different basis - random result
                step['bob_result'] = random.randint(0, 1)
            
            transmission_log.append(step)
        
        # Calculate sifted key and QBER
        sifted_alice = []
        sifted_bob = []
        sifted_indices = []
        
        for step in transmission_log:
            if step['bases_match']:
                sifted_alice.append(step['alice_bit'])
                sifted_bob.append(step['bob_result'])
                sifted_indices.append(step['index'])
        
        errors = sum(1 for a, b in zip(sifted_alice, sifted_bob) if a != b)
        qber = errors / len(sifted_alice) if sifted_alice else 0.0
        
        # Generate shared key (only if secure)
        shared_key_bits = sifted_alice if qber < 0.11 else []
        shared_key_bytes = None
        if shared_key_bits and len(shared_key_bits) >= 32:
            # Convert to bytes (take first 256 bits = 32 bytes for AES-256)
            key_bits = shared_key_bits[:256] if len(shared_key_bits) >= 256 else shared_key_bits
            while len(key_bits) < 256:
                key_bits.append(random.randint(0, 1))
            
            byte_array = bytearray()
            for j in range(0, len(key_bits), 8):
                byte_val = sum(key_bits[j + k] << (7 - k) for k in range(8) if j + k < len(key_bits))
                byte_array.append(byte_val)
            shared_key_bytes = base64.b64encode(bytes(byte_array[:32])).decode('ascii')
        
        # Eve's stats
        eve_stats = eve.stats if eve else None
        eve_analysis = eve.get_detection_analysis() if eve else None
        
        return jsonify({
            'success': True,
            'num_qubits': num_qubits,
            'eve_enabled': eve_enabled,
            'interception_rate': interception_rate,
            'channel_noise': channel_noise,
            
            # Detailed transmission log
            'transmission_log': transmission_log,
            
            # Sifted key info
            'sifted_indices': sifted_indices,
            'sifted_length': len(sifted_alice),
            'sifting_rate': len(sifted_alice) / num_qubits if num_qubits > 0 else 0,
            
            # QBER
            'qber': round(qber, 4),
            'qber_percentage': round(qber * 100, 2),
            'errors_detected': errors,
            'qber_threshold': 0.11,
            
            # Security
            'secure': qber < 0.11,
            'eve_detected': qber >= 0.11,
            'shared_key_b64': shared_key_bytes,
            
            # Eve stats
            'eve_stats': eve_stats,
            'eve_analysis': eve_analysis
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Detailed Eve simulation failed: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/encrypt-message', methods=['POST'])
@jwt_required()
def encrypt_message_with_quantum_key():
    """
    Encrypt a message using a quantum-derived key (AES-256-GCM).
    
    Demonstrates how the quantum key is used for actual encryption.
    """
    payload = request.get_json(silent=True) or {}
    
    message = payload.get('message', '')
    key_b64 = payload.get('key_b64')
    
    if not message:
        return jsonify({'error': 'Message is required'}), 400
    if not key_b64:
        return jsonify({'error': 'Quantum key (key_b64) is required'}), 400
    
    try:
        # Decode key
        key_bytes = base64.b64decode(key_b64)
        
        # Ensure 32 bytes for AES-256
        if len(key_bytes) < 32:
            # Derive 32 bytes using SHA-256
            key_bytes = hashlib.sha256(key_bytes).digest()
        else:
            key_bytes = key_bytes[:32]
        
        # Generate random nonce
        nonce = os.urandom(12)
        
        # Encrypt with AES-GCM
        aesgcm = AESGCM(key_bytes)
        ciphertext = aesgcm.encrypt(nonce, message.encode('utf-8'), None)
        
        # Combine nonce + ciphertext for transmission
        encrypted_data = nonce + ciphertext
        encrypted_b64 = base64.b64encode(encrypted_data).decode('ascii')
        
        return jsonify({
            'success': True,
            'encrypted_b64': encrypted_b64,
            'algorithm': 'AES-256-GCM',
            'original_length': len(message),
            'encrypted_length': len(encrypted_data)
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Message encryption failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/decrypt-message', methods=['POST'])
@jwt_required()
def decrypt_message_with_quantum_key():
    """
    Decrypt a message using a quantum-derived key (AES-256-GCM).
    """
    payload = request.get_json(silent=True) or {}
    
    encrypted_b64 = payload.get('encrypted_b64')
    key_b64 = payload.get('key_b64')
    
    if not encrypted_b64:
        return jsonify({'error': 'Encrypted message (encrypted_b64) is required'}), 400
    if not key_b64:
        return jsonify({'error': 'Quantum key (key_b64) is required'}), 400
    
    try:
        # Decode key
        key_bytes = base64.b64decode(key_b64)
        
        # Ensure 32 bytes for AES-256
        if len(key_bytes) < 32:
            key_bytes = hashlib.sha256(key_bytes).digest()
        else:
            key_bytes = key_bytes[:32]
        
        # Decode encrypted data
        encrypted_data = base64.b64decode(encrypted_b64)
        
        # Extract nonce and ciphertext
        nonce = encrypted_data[:12]
        ciphertext = encrypted_data[12:]
        
        # Decrypt
        aesgcm = AESGCM(key_bytes)
        plaintext = aesgcm.decrypt(nonce, ciphertext, None)
        
        return jsonify({
            'success': True,
            'message': plaintext.decode('utf-8'),
            'algorithm': 'AES-256-GCM'
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Message decryption failed: {e}")
        return jsonify({'error': f'Decryption failed: {str(e)}'}), 500


@quantum_bp.route('/eve/demo/start', methods=['POST'])
@jwt_required()
def start_eve_demo():
    """
    Start a multi-device Eve demonstration session.
    
    This creates an active session that other devices can join as Alice, Bob, or Eve.
    Returns a session code that other devices can use to join.
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    role = payload.get('role', 'alice')  # 'alice', 'bob', or 'eve'
    if role not in {'alice', 'bob', 'eve'}:
        role = 'alice'
    
    try:
        # Create a new demo session
        # Default interception_rate=0.0 (passive) - Eve must actively choose to intercept
        eve_session = EveInterceptionSession(
            mode='live_demo',
            status='waiting',
            interception_rate=payload.get('interception_rate', 0.0),
            creator_user_id=user_id
        )
        
        # Set the user's role
        if role == 'alice':
            eve_session.alice_user_id = user_id
        elif role == 'bob':
            eve_session.bob_user_id = user_id
        else:  # eve
            eve_session.eve_user_id = user_id
        
        db.session.add(eve_session)
        db.session.commit()
        
        # Generate a simple session code (in production, use a proper code generator)
        session_code = f"EVE-{eve_session.id:04d}"
        
        # Store the code + initialize authoritative demo_state
        state = _eve_demo_default_state(eve_session)
        state['phase'] = 'waiting'
        state['current_step'] = 0
        state['required_actions'] = []
        state['optional_actions'] = []
        state['completed_actions'] = {}
        eve_session.set_log({
            'session_code': session_code,
            'participants': {role: user_id},
            'creator_user_id': eve_session.creator_user_id,
            'demo_state': state,
            'actions': []
        })
        db.session.commit()
        
        # Build participants info
        user = User.query.get(user_id)
        participants_info = {}
        for r in ['alice', 'bob', 'eve']:
            uid = getattr(eve_session, f'{r}_user_id')
            if uid:
                u = User.query.get(uid)
                participants_info[r] = {
                    'user_id': uid,
                    'username': u.username if u else f'User#{uid}'
                }
        
        # Emit WebSocket for real-time updates
        try:
            from app import socketio
            socketio.emit(
                'eve_demo_created',
                {
                    'session_id': eve_session.id,
                    'session_code': session_code,
                    'role': role,
                    'participants': participants_info,
                    'timestamp': datetime.utcnow().isoformat()
                },
                room=f'user_{user_id}',
                namespace='/'
            )
        except Exception as e:
            current_app.logger.warning(f"Eve demo WebSocket emit failed: {e}")
        
        return jsonify({
            'success': True,
            'session_id': eve_session.id,
            'session_code': session_code,
            'role': role,
            'status': 'waiting',
            'creator_user_id': eve_session.creator_user_id,
            'participants': participants_info,
            'message': f'Demo session created. Share code "{session_code}" with other participants.'
        }), 201
        
    except Exception as e:
        current_app.logger.error(f"Eve demo start failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/join', methods=['POST'])
@jwt_required()
def join_eve_demo():
    """
    Join an existing Eve demonstration session.
    
    Request body:
    {
        "session_code": "EVE-0001",
        "role": "bob"  // 'alice', 'bob', or 'eve'
    }
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    session_code = payload.get('session_code', '').upper()
    role = payload.get('role', 'bob')
    
    if not session_code:
        return jsonify({'error': 'Session code is required'}), 400
    
    if role not in {'alice', 'bob', 'eve'}:
        return jsonify({'error': 'Role must be alice, bob, or eve'}), 400
    
    try:
        # Find the session by code
        # Session code format: EVE-XXXX where XXXX is the session ID
        try:
            session_id = int(session_code.replace('EVE-', ''))
        except ValueError:
            return jsonify({'error': 'Invalid session code format'}), 400
        
        eve_session = EveInterceptionSession.query.get(session_id)
        
        if not eve_session:
            return jsonify({'error': 'Session not found'}), 404
        
        if eve_session.status not in {'waiting', 'active', 'ready'}:
            return jsonify({'error': 'Session is no longer accepting participants'}), 400
        
        # Check if role is already taken
        if role == 'alice' and eve_session.alice_user_id:
            return jsonify({'error': 'Alice role is already taken'}), 400
        if role == 'bob' and eve_session.bob_user_id:
            return jsonify({'error': 'Bob role is already taken'}), 400
        if role == 'eve' and eve_session.eve_user_id:
            return jsonify({'error': 'Eve role is already taken'}), 400
        
        # Assign the role
        if role == 'alice':
            eve_session.alice_user_id = user_id
        elif role == 'bob':
            eve_session.bob_user_id = user_id
        else:
            eve_session.eve_user_id = user_id
        
        # Update participants in log
        log_data = eve_session.get_log()
        participants = log_data.get('participants', {})
        participants[role] = user_id
        log_data['participants'] = participants
        eve_session.set_log(log_data)
        
        # Check if minimum participants are present (Alice + Bob required, Eve is optional)
        min_present = (eve_session.alice_user_id and eve_session.bob_user_id)
        if min_present:
            eve_session.status = 'ready'
        else:
            eve_session.status = 'waiting'

        # Define all_joined (synonymous with min_present for this optional-Eve flow)
        all_joined = min_present

        # Update authoritative demo_state
        state = _eve_demo_get_state(eve_session)
        state['phase'] = eve_session.status
        state['current_step'] = int(state.get('current_step', 0) or 0)
        _eve_demo_set_state(eve_session, state)
        
        db.session.commit()

        # Emit authoritative demo_state so all clients render consistent state
        _eve_demo_emit_state(eve_session)
        
        # Build full participants info with usernames
        participants_info = {}
        for r, uid in [('alice', eve_session.alice_user_id), ('bob', eve_session.bob_user_id), ('eve', eve_session.eve_user_id)]:
            if uid:
                user = User.query.get(uid)
                participants_info[r] = {
                    'user_id': uid,
                    'username': user.username if user else f'User#{uid}'
                }
        
        # Notify all participants via session room AND individual rooms
        try:
            from app import socketio
            
            event_data = {
                'session_id': eve_session.id,
                'role': role,
                'user_id': user_id,
                'all_joined': all_joined,
                'status': eve_session.status,
                'participants': participants_info,
                'timestamp': datetime.utcnow().isoformat()
            }
            
            # Emit to session room (most reliable for real-time)
            session_room = f'eve_session_{eve_session.id}'
            socketio.emit('eve_demo_participant_joined', event_data, room=session_room, namespace='/')
            print(f"[Emit] eve_demo_participant_joined to room: {session_room}")
            
            # Also emit to individual user rooms as fallback
            for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id]:
                if uid:
                    socketio.emit('eve_demo_participant_joined', event_data, room=f'user_{uid}', namespace='/')
                    
        except Exception as e:
            current_app.logger.warning(f"Eve demo join WebSocket emit failed: {e}")
        
        return jsonify({
            'success': True,
            'session_id': eve_session.id,
            'role': role,
            'status': eve_session.status,
            'creator_user_id': eve_session.creator_user_id,
            'all_joined': all_joined,
            'participants': participants_info
        }), 200
        
    except Exception as e:
        current_app.logger.error(f"Eve demo join failed: {e}")
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/test-emit', methods=['POST'])
@jwt_required()
def test_emit_to_user(session_id):
    """Test endpoint to emit a test event to a user"""
    user_id = int(get_jwt_identity())
    
    try:
        from app import socketio
        from utils.websocket_events import connected_users

        current_app.logger.info("[Test] === TEST EMIT ===")
        current_app.logger.info(f"User ID: {user_id}")
        current_app.logger.info(f"Session ID: {session_id}")
        current_app.logger.info(f"Connected users: {connected_users}")

        # Inspect socketio manager rooms (best-effort) and write to debug file
        try:
            mgr = getattr(socketio.server, 'manager', None)
            rooms_snapshot = None
            if mgr and hasattr(mgr, 'rooms'):
                rooms_snapshot = mgr.rooms.get('/', {})
            current_app.logger.info(f"Socket.IO rooms keys: {list(rooms_snapshot.keys()) if rooms_snapshot is not None else 'unknown'}")
            # Also persist a small debug file for external inspection
            try:
                debug_file = r'D:\\Quantum_Encryption\\backend\\socketio_debug.log'
                session_room = f'eve_session_{session_id}'
                user_room = f'user_{user_id}'
                members_session = None
                members_user = None
                try:
                    if rooms_snapshot is not None:
                        members_session = rooms_snapshot.get(session_room)
                        members_user = rooms_snapshot.get(user_room)
                except Exception:
                    members_session = None
                    members_user = None

                with open(debug_file, 'a', encoding='utf-8') as fh:
                    fh.write(
                        f"[{datetime.utcnow().isoformat()}] TEST_EMIT user={user_id} session={session_id} connected_users={dict(connected_users)} rooms_keys={(list(rooms_snapshot.keys()) if rooms_snapshot is not None else None)} session_members={members_session} user_members={members_user}\n"
                    )
            except Exception as _fw:
                current_app.logger.warning(f"Failed to write socketio debug file: {_fw}")
        except Exception as _e:
            current_app.logger.warning(f"Failed to inspect socketio manager in test_emit: {_e}")
        
        if user_id in connected_users:
            sid = connected_users[user_id]
            
            # Try multiple emission methods
            test_payload = {
                'message': 'Test emission',
                'user_id': user_id,
                'session_id': session_id,
                'timestamp': datetime.utcnow().isoformat()
            }
            
            # Method 1: Direct to SID
            socketio.emit('test_direct_emit', test_payload, to=sid, namespace='/')
            print(f"[Emit] Directly to SID: {sid}")
            
            # Method 2: To user room
            socketio.emit('test_room_emit', test_payload, room=f'user_{user_id}', namespace='/')
            print(f"[Emit] To room: user_{user_id}")
            
            # Method 3: To session room
            socketio.emit('test_session_emit', test_payload, room=f'eve_session_{session_id}', namespace='/')
            print(f"[Emit] To room: eve_session_{session_id}")

            # Also emit a broadcast as a fallback to ensure clients receive at least one test event
            try:
                socketio.emit('test_broadcast_all', test_payload, namespace='/')
                print("[Emit] test_broadcast_all to all connected clients")
            except Exception:
                pass
            
            return jsonify({
                'success': True,
                'user_id': user_id,
                'sid': sid,
                'methods_tried': ['direct_to_sid', 'user_room', 'session_room'],
                'connected_users': dict(connected_users),
                'rooms_keys': (list(rooms_snapshot.keys()) if rooms_snapshot is not None else None)
            }), 200
        else:
            return jsonify({
                'success': False,
                'error': 'User not connected to WebSocket',
                'user_id': user_id,
                'connected_users': list(connected_users.keys())
            }), 400
            
    except Exception as e:
        print(f"[Error] Test emit failed: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/run', methods=['POST'])
@jwt_required()
def run_eve_demo(session_id):
    """
    Execute the Eve demo simulation.
    
    This runs the BB84 protocol with Eve's interception and broadcasts
    results to all participants in real-time.
    """
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    print(f"\n=== Starting Eve Demo ===")
    print(f"Session ID: {session_id}")
    print(f"Requester User ID: {user_id}")
    print(f"Payload: {payload}")
    
    eve_session = EveInterceptionSession.query.get(session_id)
    
    if not eve_session:
        print(f"[Error] Session {session_id} not found")
        return jsonify({'error': 'Session not found'}), 404
    
    print(f"Session Status: {eve_session.status}")
    print(f"Participants: Alice={eve_session.alice_user_id}, Bob={eve_session.bob_user_id}, Eve={eve_session.eve_user_id}")
    
    # Verify user is a participant (Eve may be None)
    valid_participants = {uid for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id] if uid}
    if user_id not in valid_participants:
        print(f"[Error] User {user_id} is not a participant")
        return jsonify({'error': 'Unauthorized - not a participant'}), 403
    
    # Minimum requirement: Alice and Bob must be present
    if not eve_session.alice_user_id or not eve_session.bob_user_id:
        print(f"[Error] Missing required participants")
        return jsonify({'error': 'Alice and Bob are required to start the demo'}), 400
    
    if eve_session.status not in {'ready', 'waiting'}:
        print(f"[Error] Invalid status: {eve_session.status}")
        return jsonify({'error': f'Session cannot be run in status: {eve_session.status}'}), 400
    
    try:
        # NOTE: interception_rate is NOT updated from payload here!
        # Eve's interception rate is set via:
        # 1. Session creation (defaults to 0 = no interception)
        # 2. Eve's explicit 'eve_intercept' action (which updates session rate)
        # Alice should NOT control this.
        
        key_length = payload.get('key_length', 256)
        key_length = max(64, min(key_length, 512))
        
        channel_noise = payload.get('channel_noise', 0.0)
        channel_noise = max(0.0, min(0.15, float(channel_noise)))
        
        use_decoy_states = payload.get('use_decoy_states', False)
        privacy_amplification = payload.get('privacy_amplification', False)
        
        print(f"   Session interception_rate: {eve_session.interception_rate}")
        print(f"   Eve user present: {bool(eve_session.eve_user_id)}")
        
        eve_session.status = 'active'
        # Authoritative demo_state: everyone sees we are now in an interactive, paused progression
        state = _eve_demo_get_state(eve_session)
        state['phase'] = 'running'
        state['current_step'] = 1
        # Required actions to progress (Eve action is optional by default)
        # These map to the demo steps shown in the UI.
        state['required_actions'] = [
            'prepare_qubits',
            'encrypt_message',
            'transmit_qubits',
            'bob_measure',
            'reveal_bases'
        ]
        state['optional_actions'] = ['eve_intercept']
        state['completed_actions'] = {}
        _eve_demo_set_state(eve_session, state)

        db.session.commit()
        _eve_demo_emit_state(eve_session)
        
        print(f"[Success] Session status updated to 'active'")
        
        # Notify all participants that demo is starting
        from app import socketio
        participant_ids = [uid for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id] if uid]
        
        print(f"[Notify] {len(participant_ids)} participants that demo is starting...")
        
        # Emit to session room
        session_room = f'eve_session_{session_id}'
        socketio.emit(
            'eve_demo_starting',
            {
                'session_id': session_id,
                'interception_rate': eve_session.interception_rate,
                'key_length': key_length,
                'timestamp': datetime.utcnow().isoformat()
            },
            room=session_room,
            namespace='/'
        )
        print(f"[Emit] To room: {session_room}")
        
        # Also emit to individual rooms
        for uid in participant_ids:
            socketio.emit(
                'eve_demo_starting',
                {
                    'session_id': session_id,
                    'interception_rate': eve_session.interception_rate,
                    'key_length': key_length,
                    'timestamp': datetime.utcnow().isoformat()
                },
                room=f'user_{uid}',
                namespace='/'
            )
            print(f"[Emit] To user_{uid}")
        
        print(f"[Sim] Running BB84 simulation with Eve...")
        
        # Determine if Eve should be enabled
        # Eve is ONLY enabled if:
        # 1. An Eve user has joined the session (eve_session.eve_user_id is set)
        # 2. The interception_rate > 0 (set via Eve's action, defaults to 0)
        # NOTE: If interception_rate is 0 (default), Eve is "passive" and just watches
        is_eve_present = bool(eve_session.eve_user_id)
        
        # Use session's interception rate (set by Eve's action or defaults to 0)
        effective_interception_rate = eve_session.interception_rate or 0.0
        effective_interception_rate = max(0.0, min(1.0, float(effective_interception_rate)))
        
        # Eve only intercepts if she's present AND has a non-zero interception rate
        should_enable_eve = is_eve_present and (effective_interception_rate > 0)
        
        print(f"   Eve present: {is_eve_present}")
        print(f"   Effective interception rate: {effective_interception_rate}")
        print(f"   Eve enabled for simulation: {should_enable_eve}")

        # Run the simulation (server-side computes instantly; UI progression is driven by demo_state)
        bb84_eve = BB84WithEve(
            key_length=key_length,
            channel_noise=channel_noise,
            eve_enabled=should_enable_eve,
            eve_interception_rate=effective_interception_rate if should_enable_eve else 0.0,
            use_decoy_states=use_decoy_states,
            privacy_amplification=privacy_amplification
        )
        
        result = bb84_eve.run_simulation()
        
        print(f"[Success] Simulation complete!")
        print(f"QBER: {result['qber']:.4f}")
        print(f"Eve Detected: {result['eve_detected']}")
        
        # Update session with results
        eve_session.qubits_intercepted = result['eve_stats']['qubits_intercepted'] if 'eve_stats' in result else 0
        eve_session.qubits_total = result['bits_transmitted']
        eve_session.correct_basis_guesses = result['eve_stats']['correct_basis_guesses'] if 'eve_stats' in result else 0
        eve_session.errors_induced = result['eve_stats']['errors_induced'] if 'eve_stats' in result else 0
        eve_session.bits_learned = result['eve_stats']['bits_learned'] if 'eve_stats' in result else 0
        eve_session.qber_observed = result['qber']
        eve_session.qber_from_eve = result['eve_analysis']['expected_qber_increase'] if 'eve_analysis' in result else 0
        eve_session.eve_detected = result['eve_detected']
        eve_session.detection_confidence = result['eve_analysis']['detection_probability'] if 'eve_analysis' in result else 0
        # Persist results but keep session interactive until required actions are complete.
        # We'll flip to "completed" in the /action endpoint once all required actions are satisfied.
        eve_session.completed_at = None
        
        # Store detailed log
        log_data = eve_session.get_log()
        log_data['result'] = {
            'alice_bits_sample': result['alice_bits_sample'],
            'alice_bases_sample': result['alice_bases_sample'],
            'bob_bases_sample': result['bob_bases_sample'],
            'bob_measurements_sample': result['bob_measurements_sample'],
            'sifted_key_sample': result['sifted_key_sample'],
            'eve_actions_sample': result.get('eve_actions_sample', []),
            'key_length_sifted': result['key_length_sifted'],
            'sifting_rate': result['sifting_rate'],
            # New Advanced Features
            'is_decoy_sample': result.get('is_decoy_sample', []),
            'decoy_mode': result.get('decoy_mode', False),
            'decoy_qber': result.get('decoy_qber', 0.0),
            'privacy_amplification': result.get('privacy_amplification', False),
            'amplification_stats': result.get('amplification_stats', {})
        }
        # Store detailed log + stash a flag that simulation is ready
        log_data['simulation_ready'] = True
        eve_session.set_log(log_data)
        db.session.commit()
        
        print(f"[DB] Session results saved to database")
        
        # Move to awaiting_actions; clients should complete actions before we reveal results.
        state = _eve_demo_get_state(eve_session)
        state['phase'] = 'awaiting_actions'
        state['current_step'] = 1
        _eve_demo_set_state(eve_session, state)
        db.session.commit()
        _eve_demo_emit_state(eve_session)
        
        print(f"[Success] === Demo Complete ===\\n")
        
        return jsonify({
            'success': True,
            'session_id': session_id,
            'status': eve_session.status,
            'eve_stats': result.get('eve_stats', {}),
            'eve_analysis': result.get('eve_analysis', {})
        }), 200
        
    except Exception as e:
        current_app.logger.error(f'Eve demo run failed: {e}')
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/leave', methods=['POST'])
@jwt_required()
def leave_eve_demo(session_id):
    """Participant leaves an Eve demo session"""
    user_id = int(get_jwt_identity())
    try:
        eve_session = EveInterceptionSession.query.get(session_id)
        if not eve_session:
            return jsonify({'error': 'Session not found'}), 404

        # Remove participant assignment if matches
        removed_role = None
        if eve_session.alice_user_id == user_id:
            eve_session.alice_user_id = None
            removed_role = 'alice'
        if eve_session.bob_user_id == user_id:
            eve_session.bob_user_id = None
            removed_role = 'bob'
        if eve_session.eve_user_id == user_id:
            eve_session.eve_user_id = None
            removed_role = 'eve'

        # Update participants log
        log_data = eve_session.get_log()
        participants = log_data.get('participants', {})
        participants.pop(removed_role, None)
        log_data['participants'] = participants
        eve_session.set_log(log_data)

        # Recompute whether all participants are present
        all_present = bool(eve_session.alice_user_id and eve_session.bob_user_id and eve_session.eve_user_id)

        # If a demo is already active, keep it active. Otherwise set to 'ready' if everyone present, else 'waiting'
        if eve_session.status == 'active':
            # keep active
            pass
        else:
            eve_session.status = 'ready' if all_present else 'waiting'

        db.session.commit()

        # Notify via WebSocket
        try:
            from app import socketio
            session_room = f'eve_session_{eve_session.id}'
            payload = {
                'session_id': eve_session.id,
                'user_id': user_id,
                'role': removed_role,
                'status': eve_session.status,
                'creator_user_id': eve_session.creator_user_id,
                'timestamp': datetime.utcnow().isoformat()
            }
            socketio.emit('eve_demo_participant_left', payload, room=session_room, namespace='/')
            for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id]:
                if uid:
                    socketio.emit('eve_demo_participant_left', payload, room=f'user_{uid}', namespace='/')
        except Exception as e:
            current_app.logger.warning(f'Eve demo leave WebSocket emit failed: {e}')

        return jsonify({'success': True, 'removed_role': removed_role, 'status': eve_session.status}), 200
    except Exception as e:
        current_app.logger.error(f'Eve demo leave failed: {e}')
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/end', methods=['POST'])
@jwt_required()
def end_eve_demo(session_id):
    """End (abort) an Eve demo session — sets status to 'aborted' and notifies participants"""
    user_id = int(get_jwt_identity())
    try:
        eve_session = EveInterceptionSession.query.get(session_id)
        if not eve_session:
            return jsonify({'error': 'Session not found'}), 404

        # Only participants (or creator) may end the session
        if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id, eve_session.creator_user_id}:
            return jsonify({'error': 'Unauthorized - not a participant'}), 403

        eve_session.status = 'aborted'
        eve_session.completed_at = datetime.utcnow()
        db.session.commit()

        # Notify via WebSocket
        try:
            from app import socketio
            session_room = f'eve_session_{eve_session.id}'
            payload = {
                'session_id': eve_session.id,
                'ended_by': user_id,
                'status': eve_session.status,
                'creator_user_id': eve_session.creator_user_id,
                'timestamp': datetime.utcnow().isoformat()
            }
            socketio.emit('eve_demo_ended', payload, room=session_room, namespace='/')
            for uid in [eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id]:
                if uid:
                    socketio.emit('eve_demo_ended', payload, room=f'user_{uid}', namespace='/')
        except Exception as e:
            current_app.logger.warning(f'Eve demo end WebSocket emit failed: {e}')

        return jsonify({'success': True, 'status': 'aborted', 'creator_user_id': eve_session.creator_user_id}), 200
    except Exception as e:
        current_app.logger.error(f'Eve demo end failed: {e}')
        return jsonify({'error': str(e)}), 500


@quantum_bp.route('/eve/demo/<int:session_id>/status', methods=['GET'])
@jwt_required()
def get_eve_demo_status(session_id):
    """Get the current status of an Eve demo session, including result if completed"""
    user_id = int(get_jwt_identity())
    
    eve_session = EveInterceptionSession.query.get(session_id)
    
    if not eve_session:
        return jsonify({'error': 'Session not found'}), 404
    
    # Verify user is a participant
    if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id}:
        return jsonify({'error': 'Unauthorized - not a participant'}), 403
    
    # Determine user's role
    if user_id == eve_session.alice_user_id:
        role = 'alice'
    elif user_id == eve_session.bob_user_id:
        role = 'bob'
    else:
        role = 'eve'
    
    # Build full participants info with usernames
    participants_info = {}
    for r, uid in [('alice', eve_session.alice_user_id), ('bob', eve_session.bob_user_id), ('eve', eve_session.eve_user_id)]:
        if uid:
            user = User.query.get(uid)
            participants_info[r] = {
                'user_id': uid,
                'username': user.username if user else f'User#{uid}'
            }
    
    # Check if all participants are present
    all_joined = bool(eve_session.alice_user_id and eve_session.bob_user_id and eve_session.eve_user_id)

    # Build the response
    response = {
        'success': True,
        'session_id': eve_session.id,
        'status': eve_session.status,
        'your_role': role,
        'all_joined': all_joined,
        'participants': participants_info,
        'interception_rate': eve_session.interception_rate,
        'creator_user_id': eve_session.creator_user_id,
        'session': eve_session.to_dict(include_log=True),
        'demo_state': _eve_demo_build_state_for_user(eve_session, user_id)
    }
    
    # If session is completed, also include legacy result field (for backward compatibility)
    if eve_session.status == 'completed' and eve_session.qber_observed is not None:
        log_data = eve_session.get_log()
        result_log = log_data.get('result', {})
        
        # Build role-specific result
        result = {
            'session_id': eve_session.id,
            'qber': eve_session.qber_observed,
            'qber_percentage': round(eve_session.qber_observed * 100, 2) if eve_session.qber_observed else 0,
            'qber_threshold': 11.0,
            'eve_detected': eve_session.eve_detected,
            'secure': not eve_session.eve_detected,
            'key_length_sifted': result_log.get('key_length_sifted', 128),
            'sifting_rate': round(result_log.get('sifting_rate', 0.5) * 100, 1),
            'role': role,
            'eve_stats': {
                'qubits_intercepted': eve_session.qubits_intercepted,
                'correct_basis_guesses': eve_session.correct_basis_guesses,
                'errors_induced': eve_session.errors_induced,
                'bits_learned': eve_session.bits_learned
            }
        }
        
        # Add role-specific sample data from log
        if role == 'alice':
            result['your_bits_sample'] = result_log.get('alice_bits_sample', [])
            result['your_bases_sample'] = result_log.get('alice_bases_sample', [])
        elif role == 'bob':
            result['your_measurements_sample'] = result_log.get('bob_measurements_sample', [])
            result['your_bases_sample'] = result_log.get('bob_bases_sample', [])
        else:  # Eve
            result['eve_actions'] = result_log.get('eve_actions_sample', [])
        
        response['result'] = result
    
    return jsonify(response), 200


def _get_eve_interpretation(result: dict) -> str:
    """Generate human-readable interpretation of Eve simulation results"""
    qber = result['qber']
    threshold = result['qber_threshold']
    eve_detected = result['eve_detected']
    interception_rate = result.get('eve_interception_rate', 0)
    
    if interception_rate == 0:
        return "No eavesdropping occurred. The quantum channel is secure."
    
    if eve_detected:
        return (
            f"EAVESDROPPING DETECTED! QBER of {qber:.1%} exceeds the {threshold:.0%} threshold. "
            f"Eve intercepted ~{interception_rate:.0%} of qubits, inducing detectable errors. "
            f"In a real QKD system, the key exchange would be ABORTED to prevent information leak. "
            f"This demonstrates quantum security: Eve cannot read qubits without disturbing them."
        )
    else:
        eve_stats = result.get('eve_stats', {})
        bits_learned = eve_stats.get('bits_learned', 0)
        return (
            f"Eve intercepted ~{interception_rate:.0%} of qubits but QBER ({qber:.1%}) stayed below threshold ({threshold:.0%}). "
            f"Eve learned approximately {bits_learned} bits. "
            f"At higher interception rates, Eve would be detected. "
            f"This shows the trade-off: more interception = higher detection probability."
        )


# ============================================================================
# Demo Timeline Endpoints - Step-by-step execution layer
# ============================================================================

@quantum_bp.route('/eve/demo/<int:session_id>/timeline', methods=['GET'])
@jwt_required()
def get_demo_timeline(session_id):
    """
    Get the full demo timeline for a session.
    
    The timeline is built from the simulation result and provides
    step-by-step events for educational visualization.
    """
    from demo_engine import build_bb84_timeline, DemoTimeline
    
    user_id = int(get_jwt_identity())
    
    eve_session = EveInterceptionSession.query.get(session_id)
    if not eve_session:
        return jsonify({'error': 'Session not found'}), 404
    
    # Verify user is a participant
    if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id}:
        return jsonify({'error': 'Unauthorized'}), 403
    
    # Determine user's role
    if user_id == eve_session.alice_user_id:
        role = 'alice'
    elif user_id == eve_session.bob_user_id:
        role = 'bob'
    else:
        role = 'eve'
    
    log_data = eve_session.get_log() or {}
    
    # Check if timeline is already cached in log
    cached_timeline = log_data.get('demo_timeline')
    if cached_timeline:
        timeline = DemoTimeline.from_dict(cached_timeline)
    else:
        # Build timeline from simulation result
        result_log = log_data.get('result')
        if not result_log:
            return jsonify({'error': 'Simulation not yet run - no result data'}), 400
        
        # Reconstruct minimal result dict for timeline builder
        result = {
            'key_length_requested': 256,
            'key_length_sifted': result_log.get('key_length_sifted', 128),
            'bits_transmitted': eve_session.qubits_total or 256,
            'qber': eve_session.qber_observed or 0.0,
            'qber_threshold': 0.11,
            'eve_detected': eve_session.eve_detected,
            'secure': not eve_session.eve_detected,
            'sifting_rate': result_log.get('sifting_rate', 0.5),
            'errors_detected': int((eve_session.qber_observed or 0) * result_log.get('key_length_sifted', 128)),
            'alice_bits_sample': result_log.get('alice_bits_sample', []),
            'alice_bases_sample': result_log.get('alice_bases_sample', []),
            'bob_bases_sample': result_log.get('bob_bases_sample', []),
            'bob_measurements_sample': result_log.get('bob_measurements_sample', []),
            'eve_actions_sample': result_log.get('eve_actions_sample', []),
            'eve_stats': {
                'qubits_intercepted': eve_session.qubits_intercepted or 0,
                'correct_basis_guesses': eve_session.correct_basis_guesses or 0,
                'errors_induced': eve_session.errors_induced or 0,
                'bits_learned': eve_session.bits_learned or 0
            }
        }
        
        timeline = build_bb84_timeline(
            session_id=session_id,
            result=result,
            interception_rate=eve_session.interception_rate or 0.0,
            channel_noise=0.0,
            message=log_data.get('demo_state', {}).get('message', '')
        )
        
        # Cache timeline
        log_data['demo_timeline'] = timeline.to_dict()
        eve_session.set_log(log_data)
        db.session.commit()
    
    # Filter timeline events by role visibility and allowed phases
    timeline_data = timeline.to_dict()
    state = _eve_demo_get_state(eve_session)
    max_allowed_step = _eve_demo_max_allowed_step(state, timeline)

    allowed_phases = _eve_demo_allowed_phases(state)
    if allowed_phases is not None:
        events_iter = timeline_data.get('events', [])[:max_allowed_step]
    else:
        events_iter = timeline_data.get('events', [])

    filtered_events = []
    for event in events_iter:
        visibility = event.get('visibility', {})
        role_visibility = visibility.get(role, 'none')
        if role_visibility != 'none':
            # Include role-specific perspective
            perspective = event.get('perspectives', {}).get(role)
            filtered_event = {
                'sequence': event['sequence'],
                'event_type': event['event_type'],
                'phase': event['phase'],
                'timestamp': event['timestamp'],
                'visibility': role_visibility,
                'your_perspective': perspective,
                'explanation': event.get('explanation') if role_visibility == 'full' else None
            }
            # Include data if full visibility
            if role_visibility == 'full':
                filtered_event['data'] = event.get('data', {})
            filtered_events.append(filtered_event)
    
    return jsonify({
        'session_id': session_id,
        'role': role,
        'total_steps': timeline_data['total_steps'],
        'current_step': timeline_data['current_step'],
        'paused': timeline_data['paused'],
        'max_allowed_step': max_allowed_step,
        'allowed_phases': list(allowed_phases) if allowed_phases is not None else None,
        'events': filtered_events
    }), 200


@quantum_bp.route('/eve/demo/<int:session_id>/step', methods=['POST'])
@jwt_required()
def demo_step(session_id):
    """
    Step through the demo timeline.
    
    Actions: 'next', 'previous', 'seek'
    For 'seek', provide 'position' in payload.
    """
    from demo_engine import DemoTimeline, playback_manager
    
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    eve_session = EveInterceptionSession.query.get(session_id)
    if not eve_session:
        return jsonify({'error': 'Session not found'}), 404
    
    # Verify user is a participant
    if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id}:
        return jsonify({'error': 'Unauthorized'}), 403
    
    # Determine user's role
    if user_id == eve_session.alice_user_id:
        role = 'alice'
    elif user_id == eve_session.bob_user_id:
        role = 'bob'
    else:
        role = 'eve'
    
    log_data = eve_session.get_log() or {}
    cached_timeline = log_data.get('demo_timeline')
    
    if not cached_timeline:
        return jsonify({'error': 'Timeline not yet generated - call /timeline first'}), 400
    
    timeline = DemoTimeline.from_dict(cached_timeline)
    
    action = payload.get('action', 'next')

    state = _eve_demo_get_state(eve_session)
    max_allowed_step = _eve_demo_max_allowed_step(state, timeline)

    current_event = None
    locked = False
    if action == 'next':
        if timeline.position >= max_allowed_step:
            locked = True
        else:
            current_event = timeline.next()
    elif action == 'previous':
        current_event = timeline.previous()
    elif action == 'seek':
        position = int(payload.get('position', 0))
        position = min(position, max_allowed_step)
        events = timeline.seek(position)
        current_event = events[-1] if events else None
    else:
        return jsonify({'error': f'Unknown action: {action}'}), 400
    
    # Update cached timeline position
    log_data['demo_timeline'] = timeline.to_dict()
    eve_session.set_log(log_data)
    db.session.commit()
    
    # Emit step event to session room (only if movement occurred)
    try:
        from app import socketio
        session_room = f'eve_session_{session_id}'
        
        step_event = {
            'session_id': session_id,
            'action': action,
            'current_step': timeline.position,
            'total_steps': len(timeline),
            'max_allowed_step': max_allowed_step,
            'locked': locked,
            'timestamp': datetime.utcnow().isoformat()
        }
        
        if current_event:
            step_event['event'] = {
                'sequence': current_event.sequence,
                'event_type': current_event.event_type,
                'phase': current_event.phase
            }
        
        try:
            mgr = getattr(socketio.server, 'manager', None)
            rooms_snapshot = None
            if mgr and hasattr(mgr, 'rooms'):
                rooms_snapshot = mgr.rooms.get('/', {})
            current_app.logger.info(f"Emitting demo_step_changed to room={session_room}; rooms_snapshot_keys={list(rooms_snapshot.keys()) if rooms_snapshot is not None else 'unknown'}")
        except Exception as _e:
            current_app.logger.warning(f"Failed to inspect socketio manager before demo_step_changed: {_e}")

        if current_event or action == 'previous' or action == 'seek':
            socketio.emit('demo_step_changed', step_event, room=session_room, namespace='/')
        
        # Emit role-specific event to each participant
        for uid, r in [(eve_session.alice_user_id, 'alice'), 
                       (eve_session.bob_user_id, 'bob'), 
                       (eve_session.eve_user_id, 'eve')]:
            if uid and current_event:
                visibility = current_event.visibility.get(r, 'none')
                if visibility != 'none':
                    role_event = {
                        'session_id': session_id,
                        'current_step': timeline.position,
                        'max_allowed_step': max_allowed_step,
                        'event': {
                            'sequence': current_event.sequence,
                            'event_type': current_event.event_type,
                            'phase': current_event.phase,
                            'visibility': visibility,
                            'your_perspective': current_event.perspectives.get(r),
                            'data': current_event.data if visibility == 'full' else None,
                            'explanation': current_event.explanation if visibility == 'full' else None
                        }
                    }
                    try:
                        # Log members of the per-user room (best-effort)
                        try:
                            members = None
                            if mgr and rooms_snapshot is not None:
                                members = rooms_snapshot.get(f'user_{uid}')
                            current_app.logger.info(f"Emitting demo_event to user_{uid}; members={members}")
                        except Exception:
                            pass
                    except Exception:
                        pass
                    socketio.emit('demo_event', role_event, room=f'user_{uid}', namespace='/')
                    
    except Exception as e:
        current_app.logger.warning(f"Demo step emit failed: {e}")
    
    # Return current event for requesting user
    response = {
        'session_id': session_id,
        'current_step': timeline.position,
        'total_steps': len(timeline),
        'paused': timeline.paused,
        'max_allowed_step': max_allowed_step,
        'locked': locked
    }
    
    if current_event:
        visibility = current_event.visibility.get(role, 'none')
        response['event'] = {
            'sequence': current_event.sequence,
            'event_type': current_event.event_type,
            'phase': current_event.phase,
            'visibility': visibility,
            'your_perspective': current_event.perspectives.get(role),
            'data': current_event.data if visibility == 'full' else None,
            'explanation': current_event.explanation if visibility == 'full' else None
        }
    
    return jsonify(response), 200


@quantum_bp.route('/eve/demo/<int:session_id>/control', methods=['POST'])
@jwt_required()
def demo_control(session_id):
    """
    Control demo playback.
    
    Actions: 'pause', 'resume', 'reset', 'auto_play'
    For 'auto_play', provide 'interval_ms' (default 1000).
    """
    from demo_engine import DemoTimeline
    
    user_id = int(get_jwt_identity())
    payload = request.get_json(silent=True) or {}
    
    eve_session = EveInterceptionSession.query.get(session_id)
    if not eve_session:
        return jsonify({'error': 'Session not found'}), 404
    
    # Verify user is a participant
    if user_id not in {eve_session.alice_user_id, eve_session.bob_user_id, eve_session.eve_user_id}:
        return jsonify({'error': 'Unauthorized'}), 403
    
    log_data = eve_session.get_log() or {}
    cached_timeline = log_data.get('demo_timeline')
    
    if not cached_timeline:
        return jsonify({'error': 'Timeline not yet generated'}), 400
    
    timeline = DemoTimeline.from_dict(cached_timeline)
    
    action = payload.get('action', 'pause')
    state = _eve_demo_get_state(eve_session)
    max_allowed_step = _eve_demo_max_allowed_step(state, timeline)
    
    if action == 'pause':
        timeline.paused = True
        # Stop any running server-side playback
        try:
            playback_manager.stop(session_id)
        except Exception:
            pass
    elif action == 'resume':
        timeline.paused = False
    elif action == 'reset':
        timeline.reset()
        try:
            playback_manager.stop(session_id)
        except Exception:
            pass
    elif action == 'auto_play':
        # Start server-side playback only up to the allowed step
        interval_ms = int(payload.get('interval_ms', 1000) or 1000)
        if timeline.position >= max_allowed_step:
            timeline.paused = True
        else:
            timeline.paused = False
            try:
                playback_manager.start(session_id, timeline, interval_ms=interval_ms, max_position=max_allowed_step)
            except Exception as e:
                current_app.logger.warning(f"Playback start failed: {e}")
    else:
        return jsonify({'error': f'Unknown control action: {action}'}), 400
    
    # Update cached timeline
    log_data['demo_timeline'] = timeline.to_dict()
    eve_session.set_log(log_data)
    db.session.commit()
    
    # Emit control event
    try:
        from app import socketio
        session_room = f'eve_session_{session_id}'
        
        control_event = {
            'session_id': session_id,
            'action': action,
            'paused': timeline.paused,
            'current_step': timeline.position,
            'total_steps': len(timeline),
            'max_allowed_step': max_allowed_step,
            'interval_ms': payload.get('interval_ms', 1000) if action == 'auto_play' else None,
            'timestamp': datetime.utcnow().isoformat()
        }
        
        socketio.emit('demo_control', control_event, room=session_room, namespace='/')
        
    except Exception as e:
        current_app.logger.warning(f"Demo control emit failed: {e}")
    
    return jsonify({
        'session_id': session_id,
        'action': action,
        'paused': timeline.paused,
        'current_step': timeline.position,
        'total_steps': len(timeline),
        'max_allowed_step': max_allowed_step
    }), 200