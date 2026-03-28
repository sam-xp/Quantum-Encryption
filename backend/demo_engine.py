# demo_engine.py
# Demo execution layer for real-time quantum protocol visualization
# This module wraps existing protocol outputs to generate educational event timelines

from dataclasses import dataclass, field, asdict
from typing import List, Dict, Any, Optional
from datetime import datetime
import json


# Visibility levels for perspective-based rendering
VISIBILITY_FULL = 'full'
VISIBILITY_PARTIAL = 'partial'
VISIBILITY_NONE = 'none'
VISIBILITY_DELAYED = 'delayed'


@dataclass
class DemoEvent:
    """Single event in the demo timeline."""
    sequence: int
    event_type: str
    phase: str
    timestamp: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    data: Dict[str, Any] = field(default_factory=dict)
    visibility: Dict[str, str] = field(default_factory=dict)
    perspectives: Dict[str, Optional[Dict[str, Any]]] = field(default_factory=dict)
    explanation: Optional[Dict[str, Any]] = None

    def to_dict(self) -> dict:
        return asdict(self)


class DemoTimeline:
    """
    Ordered collection of demo events with navigation support.
    """

    def __init__(self, session_id: int):
        self.session_id = session_id
        self.events: List[DemoEvent] = []
        self.position: int = 0
        self.paused: bool = False

    def append(self, event: DemoEvent):
        self.events.append(event)

    def __len__(self):
        return len(self.events)

    def get_event(self, index: int) -> Optional[DemoEvent]:
        if 0 <= index < len(self.events):
            return self.events[index]
        return None

    def next(self) -> Optional[DemoEvent]:
        if self.position >= len(self.events):
            return None
        event = self.events[self.position]
        self.position += 1
        return event

    def previous(self) -> Optional[DemoEvent]:
        if self.position <= 0:
            return None
        self.position -= 1
        return self.events[self.position]

    def seek(self, position: int) -> List[DemoEvent]:
        """Return all events up to position for state reconstruction."""
        self.position = max(0, min(position, len(self.events)))
        return self.events[:self.position]

    def reset(self):
        self.position = 0
        self.paused = False

    def to_dict(self) -> dict:
        return {
            'session_id': self.session_id,
            'total_steps': len(self.events),
            'current_step': self.position,
            'paused': self.paused,
            'events': [e.to_dict() for e in self.events]
        }

    def to_json(self) -> str:
        return json.dumps(self.to_dict())

    @classmethod
    def from_dict(cls, data: dict) -> 'DemoTimeline':
        timeline = cls(session_id=data.get('session_id', 0))
        timeline.position = data.get('current_step', 0)
        timeline.paused = data.get('paused', False)
        for e in data.get('events', []):
            timeline.append(DemoEvent(
                sequence=e.get('sequence', 0),
                event_type=e.get('event_type', ''),
                phase=e.get('phase', ''),
                timestamp=e.get('timestamp', ''),
                data=e.get('data', {}),
                visibility=e.get('visibility', {}),
                perspectives=e.get('perspectives', {}),
                explanation=e.get('explanation')
            ))
        return timeline


def _encode_state_label(bit: int, basis: str) -> str:
    """Convert bit and basis to state label."""
    if basis == '+' or basis == 0:
        return '|1>' if bit == 1 else '|0>'
    else:
        return '|->' if bit == 1 else '|+>'


def _basis_label(basis) -> str:
    """Convert basis code to label."""
    if basis in (0, '+', '0'):
        return '+'
    return 'x'


def build_bb84_timeline(
    session_id: int,
    result: dict,
    interception_rate: float = 0.0,
    channel_noise: float = 0.0,
    message: str = ''
) -> DemoTimeline:
    """
    Build a demo timeline from BB84WithEve simulation result.

    This reconstructs the step-by-step narrative from the computed output
    without requiring changes to the simulation itself.
    """
    timeline = DemoTimeline(session_id)
    seq = 0

    # Phase: Setup
    timeline.append(DemoEvent(
        sequence=seq,
        event_type='session_started',
        phase='setup',
        data={
            'session_id': session_id,
            'key_length': result.get('key_length_requested', 256),
            'interception_rate': interception_rate,
            'channel_noise': channel_noise,
            'message': message[:50] if message else ''
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_PARTIAL},
        perspectives={
            'alice': {'role': 'Sender', 'key_length': result.get('key_length_requested', 256)},
            'bob': {'role': 'Receiver', 'key_length': result.get('key_length_requested', 256)},
            'eve': {'role': 'Interceptor', 'interception_rate': interception_rate}
        },
        explanation={
            'title': 'Session Initialization',
            'text': 'Alice and Bob establish a quantum channel. Parameters are set for key length and optional eavesdropper simulation.',
            'security_note': None
        }
    ))
    seq += 1

    # Phase: Preparation (Alice prepares qubits)
    alice_bits = result.get('alice_bits_sample', [])
    alice_bases = result.get('alice_bases_sample', [])

    for i, (bit, basis) in enumerate(zip(alice_bits, alice_bases)):
        basis_label = _basis_label(basis)
        state_label = _encode_state_label(bit, basis_label)

        timeline.append(DemoEvent(
            sequence=seq,
            event_type='qubit_prepared',
            phase='preparation',
            data={
                'index': i,
                'bit': bit,
                'basis': basis_label,
                'state': state_label,
                'polarization': 0 if basis_label == '+' else 45
            },
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_NONE, 'eve': VISIBILITY_NONE},
            perspectives={
                'alice': {'index': i, 'bit': bit, 'basis': basis_label, 'state': state_label},
                'bob': None,
                'eve': None
            },
            explanation={
                'title': f'Qubit {i} Prepared',
                'text': f'Alice encodes bit {bit} in the {basis_label} basis, creating state {state_label}.',
                'math': f'|psi_{i}> = {state_label}'
            }
        ))
        seq += 1

    # Phase: Transmission with optional interception
    eve_actions = result.get('eve_actions_sample', [])
    eve_action_map = {a['index']: a for a in eve_actions if a}

    for i in range(len(alice_bits)):
        # Transmission event
        timeline.append(DemoEvent(
            sequence=seq,
            event_type='photon_transmitted',
            phase='transmission',
            data={'index': i, 'channel': 'quantum'},
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_PARTIAL, 'eve': VISIBILITY_PARTIAL},
            perspectives={
                'alice': {'index': i, 'status': 'sent'},
                'bob': {'index': i, 'status': 'arriving'},
                'eve': {'index': i, 'status': 'in_channel'}
            },
            explanation=None
        ))
        seq += 1

        # Eve interception (if applicable)
        if i in eve_action_map:
            action = eve_action_map[i]
            eve_basis = _basis_label(action.get('eve_basis', 0))
            alice_basis = _basis_label(action.get('alice_basis', 0))
            correct = (eve_basis == alice_basis)

            timeline.append(DemoEvent(
                sequence=seq,
                event_type='intercept_attempt',
                phase='interception',
                data={
                    'index': i,
                    'intercepted': action.get('measured', False),
                    'eve_basis': eve_basis,
                    'alice_basis': alice_basis,
                    'correct_basis': correct,
                    'error_induced': action.get('error_induced', False)
                },
                visibility={'alice': VISIBILITY_NONE, 'bob': VISIBILITY_NONE, 'eve': VISIBILITY_FULL},
                perspectives={
                    'alice': None,
                    'bob': None,
                    'eve': {
                        'index': i,
                        'guess': eve_basis,
                        'correct': correct,
                        'error': action.get('error_induced', False)
                    }
                },
                explanation={
                    'title': f'Interception Attempt - Qubit {i}',
                    'text': f"Eve guessed basis {eve_basis}, Alice used {alice_basis}. {'Correct - bit learned.' if correct else 'Wrong - state disturbed.'}",
                    'probability': 0.5,
                    'security_note': 'Wrong basis measurement collapses the state randomly, introducing detectable errors.' if not correct else None
                }
            ))
            seq += 1

    # Phase: Measurement (Bob measures)
    bob_bases = result.get('bob_bases_sample', [])
    bob_measurements = result.get('bob_measurements_sample', [])

    for i, (basis, measurement) in enumerate(zip(bob_bases, bob_measurements)):
        basis_label = _basis_label(basis)
        alice_basis_label = _basis_label(alice_bases[i]) if i < len(alice_bases) else '?'
        match = (basis_label == alice_basis_label)

        timeline.append(DemoEvent(
            sequence=seq,
            event_type='receiver_measurement',
            phase='measurement',
            data={
                'index': i,
                'basis': basis_label,
                'result': measurement,
                'basis_match': match
            },
            visibility={'alice': VISIBILITY_NONE, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_NONE},
            perspectives={
                'alice': None,
                'bob': {'index': i, 'basis': basis_label, 'result': measurement, 'match': match},
                'eve': None
            },
            explanation={
                'title': f'Measurement - Qubit {i}',
                'text': f'Bob measures in {basis_label} basis, result: {measurement}. {"Bases match - bit retained." if match else "Bases differ - bit discarded."}',
                'math': None
            }
        ))
        seq += 1

    # Phase: Sifting
    sifted_count = result.get('key_length_sifted', 0)
    sifting_rate = result.get('sifting_rate', 0.5)

    timeline.append(DemoEvent(
        sequence=seq,
        event_type='basis_comparison',
        phase='sifting',
        data={
            'total_transmitted': result.get('bits_transmitted', 0),
            'matching_bases': sifted_count,
            'sifting_rate': sifting_rate
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_DELAYED},
        perspectives={
            'alice': {'comparing': True, 'kept': sifted_count},
            'bob': {'comparing': True, 'kept': sifted_count},
            'eve': {'status': 'observing_public_channel'}
        },
        explanation={
            'title': 'Basis Reconciliation',
            'text': f'Alice and Bob publicly compare bases (not bit values). {sifted_count} bits retained from matching bases ({sifting_rate*100:.1f}% sifting rate).',
            'security_note': 'Eve can observe which indices are kept but not the bit values.'
        }
    ))
    seq += 1

    # Phase: Error Estimation
    qber = result.get('qber', 0.0)
    threshold = result.get('qber_threshold', 0.11)
    errors = result.get('errors_detected', 0)
    exceeds = qber >= threshold

    timeline.append(DemoEvent(
        sequence=seq,
        event_type='qber_calculated',
        phase='estimation',
        data={
            'qber': qber,
            'qber_percentage': round(qber * 100, 2),
            'threshold': threshold,
            'threshold_percentage': round(threshold * 100, 1),
            'errors_found': errors,
            'bits_compared': sifted_count,
            'exceeds_threshold': exceeds
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_FULL},
        perspectives={
            'alice': {'qber': round(qber * 100, 2), 'status': 'FAIL' if exceeds else 'PASS'},
            'bob': {'qber': round(qber * 100, 2), 'status': 'FAIL' if exceeds else 'PASS'},
            'eve': {'qber': round(qber * 100, 2), 'detection_risk': 'HIGH' if exceeds else 'LOW'}
        },
        explanation={
            'title': 'Quantum Bit Error Rate Analysis',
            'text': f'QBER = {errors}/{sifted_count} = {qber*100:.2f}%. Threshold: {threshold*100:.1f}%.',
            'math': f'QBER = errors / compared = {errors}/{sifted_count} = {qber:.4f}',
            'probability': 1.0 - (0.5 ** max(1, errors)) if exceeds else None,
            'security_note': 'QBER above 11% indicates potential eavesdropping with high probability.' if exceeds else 'QBER within acceptable limits for secure key.'
        }
    ))
    seq += 1

    # Phase: Verification
    eve_detected = result.get('eve_detected', False)
    secure = result.get('secure', True)

    timeline.append(DemoEvent(
        sequence=seq,
        event_type='eve_detection_result',
        phase='verification',
        data={
            'detected': eve_detected,
            'secure': secure,
            'action': 'abort' if eve_detected else 'proceed'
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_FULL},
        perspectives={
            'alice': {'verdict': 'ABORT - Eavesdropper detected' if eve_detected else 'PROCEED - Channel secure'},
            'bob': {'verdict': 'ABORT - Eavesdropper detected' if eve_detected else 'PROCEED - Channel secure'},
            'eve': {'verdict': 'DETECTED - Attack failed' if eve_detected else 'UNDETECTED - But limited information gained'}
        },
        explanation={
            'title': 'Security Verdict',
            'text': 'Eavesdropper DETECTED. Key exchange aborted.' if eve_detected else 'No eavesdropping detected. Key exchange proceeds.',
            'security_note': 'The no-cloning theorem prevents copying quantum states. Any measurement by Eve disturbs the state, raising QBER.' if eve_detected else None
        }
    ))
    seq += 1

    # Phase: Key Acceptance/Rejection
    if secure:
        timeline.append(DemoEvent(
            sequence=seq,
            event_type='key_accepted',
            phase='verification',
            data={
                'key_length': sifted_count,
                'secure': True
            },
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_PARTIAL},
            perspectives={
                'alice': {'key_bits': sifted_count, 'status': 'established'},
                'bob': {'key_bits': sifted_count, 'status': 'established'},
                'eve': {'key_bits': 0, 'status': 'failed_to_obtain'}
            },
            explanation={
                'title': 'Key Established',
                'text': f'{sifted_count} bit key successfully established between Alice and Bob.',
                'security_note': 'Key is information-theoretically secure against any eavesdropper.'
            }
        ))
    else:
        timeline.append(DemoEvent(
            sequence=seq,
            event_type='key_rejected',
            phase='verification',
            data={
                'reason': 'qber_exceeded',
                'secure': False
            },
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_FULL},
            perspectives={
                'alice': {'status': 'aborted', 'reason': 'QBER too high'},
                'bob': {'status': 'aborted', 'reason': 'QBER too high'},
                'eve': {'status': 'attack_detected', 'consequence': 'no_key_exchanged'}
            },
            explanation={
                'title': 'Key Exchange Aborted',
                'text': 'Key exchange terminated due to detected tampering.',
                'security_note': 'This is the fundamental security of QKD: detection is guaranteed by quantum mechanics.'
            }
        ))
    seq += 1

    return timeline


def build_entanglement_timeline(
    session_id: int,
    alice_key: list,
    bob_key: list,
    metadata: dict
) -> DemoTimeline:
    """Build demo timeline for entanglement-based key generation."""
    timeline = DemoTimeline(session_id)
    seq = 0

    # Setup
    timeline.append(DemoEvent(
        sequence=seq,
        event_type='session_started',
        phase='setup',
        data={
            'protocol': 'Entanglement-Based QKD',
            'key_size': metadata.get('key_size', len(alice_key)),
            'chsh_verification': metadata.get('entanglement_verified', False)
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_PARTIAL},
        perspectives={
            'alice': {'role': 'Party A'},
            'bob': {'role': 'Party B'},
            'eve': {'role': 'Observer'}
        },
        explanation={
            'title': 'Entanglement-Based Key Distribution',
            'text': 'Alice and Bob share entangled photon pairs (Bell states). Measurements on entangled particles are perfectly correlated.',
            'security_note': None
        }
    ))
    seq += 1

    # CHSH Test (if performed)
    chsh = metadata.get('chsh_test')
    if chsh:
        timeline.append(DemoEvent(
            sequence=seq,
            event_type='chsh_test',
            phase='entanglement',
            data={
                'S_value': chsh.get('S_abs', 0),
                'classical_bound': 2.0,
                'quantum_bound': 2.828,
                'violation': chsh.get('violation', False)
            },
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_FULL},
            perspectives={
                'alice': {'S': round(chsh.get('S_abs', 0), 3), 'verified': chsh.get('violation', False)},
                'bob': {'S': round(chsh.get('S_abs', 0), 3), 'verified': chsh.get('violation', False)},
                'eve': {'S': round(chsh.get('S_abs', 0), 3), 'implication': 'genuine_entanglement' if chsh.get('violation') else 'classical_correlations'}
            },
            explanation={
                'title': 'CHSH Bell Inequality Test',
                'text': f"S = {chsh.get('S_abs', 0):.3f}. Classical limit: 2.0. {'Violation confirmed - genuine quantum entanglement.' if chsh.get('violation') else 'No violation detected.'}",
                'math': 'S = E(a1,b1) - E(a1,b2) + E(a2,b1) + E(a2,b2)',
                'security_note': 'Bell violation proves no local hidden variable theory can explain the correlations.'
            }
        ))
        seq += 1

    # Bell pair measurements (sample)
    for i in range(min(10, len(alice_key))):
        timeline.append(DemoEvent(
            sequence=seq,
            event_type='bell_measurement',
            phase='entanglement',
            data={
                'index': i,
                'alice_result': alice_key[i],
                'bob_result': bob_key[i],
                'correlated': alice_key[i] == bob_key[i]
            },
            visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_NONE},
            perspectives={
                'alice': {'index': i, 'result': alice_key[i]},
                'bob': {'index': i, 'result': bob_key[i]},
                'eve': None
            },
            explanation={
                'title': f'Bell Pair {i} Measured',
                'text': f'Both parties measure their half of entangled pair {i}. Results are perfectly correlated.',
                'math': '|Phi+> = (|00> + |11>) / sqrt(2)'
            }
        ))
        seq += 1

    # Key established
    correlation = metadata.get('correlation', 1.0)
    timeline.append(DemoEvent(
        sequence=seq,
        event_type='key_accepted',
        phase='verification',
        data={
            'key_length': len(alice_key),
            'correlation': correlation,
            'secure': correlation > 0.99
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_PARTIAL},
        perspectives={
            'alice': {'key_bits': len(alice_key), 'correlation': round(correlation * 100, 1)},
            'bob': {'key_bits': len(alice_key), 'correlation': round(correlation * 100, 1)},
            'eve': {'key_bits': 0, 'status': 'no_access'}
        },
        explanation={
            'title': 'Entangled Key Established',
            'text': f'{len(alice_key)} bit key established with {correlation*100:.1f}% correlation.',
            'security_note': 'Entanglement-based QKD provides device-independent security.'
        }
    ))

    return timeline


def build_entropy_timeline(
    session_id: int,
    length: int,
    sample_b64: str,
    backend: str = 'qiskit'
) -> DemoTimeline:
    """Build demo timeline for quantum random number generation."""
    timeline = DemoTimeline(session_id)
    seq = 0

    timeline.append(DemoEvent(
        sequence=seq,
        event_type='entropy_request',
        phase='entropy',
        data={
            'requested_length': length,
            'backend': backend
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_NONE},
        perspectives={
            'alice': {'requesting': length, 'backend': backend},
            'bob': None,
            'eve': None
        },
        explanation={
            'title': 'Quantum Entropy Request',
            'text': f'Requesting {length} bytes of quantum random data from {backend} backend.',
            'security_note': None
        }
    ))
    seq += 1

    # Superposition creation
    timeline.append(DemoEvent(
        sequence=seq,
        event_type='superposition_created',
        phase='entropy',
        data={
            'qubits': length * 8,
            'state': 'uniform_superposition'
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_NONE},
        perspectives={
            'alice': {'qubits': length * 8, 'state': '|+>^n'},
            'bob': None,
            'eve': None
        },
        explanation={
            'title': 'Superposition State',
            'text': f'{length * 8} qubits placed in uniform superposition via Hadamard gates.',
            'math': 'H|0> = (|0> + |1>) / sqrt(2)',
            'security_note': 'True randomness from quantum measurement - fundamentally unpredictable.'
        }
    ))
    seq += 1

    # Measurement
    timeline.append(DemoEvent(
        sequence=seq,
        event_type='entropy_measured',
        phase='entropy',
        data={
            'bits_generated': length * 8,
            'sample_preview': sample_b64[:20] + '...' if len(sample_b64) > 20 else sample_b64
        },
        visibility={'alice': VISIBILITY_FULL, 'bob': VISIBILITY_FULL, 'eve': VISIBILITY_NONE},
        perspectives={
            'alice': {'bits': length * 8, 'preview': sample_b64[:16]},
            'bob': None,
            'eve': None
        },
        explanation={
            'title': 'Quantum Measurement',
            'text': f'{length * 8} bits of true quantum randomness generated.',
            'security_note': 'Unlike pseudo-random generators, quantum randomness has no seed and cannot be predicted.'
        }
    ))

    return timeline


class PlaybackManager:
    """
    Simple in-memory playback manager to run server-authoritative timeline playback.

    It uses a stop flag per-session and a background task to iterate the timeline
    and emit `demo_event` messages via Flask-SocketIO. This manager is intentionally
    lightweight and stores minimal runtime state; persistent control state remains
    in the session log via DemoTimeline serialization.
    """

    def __init__(self):
        # Mapping: session_id -> {'stop': threading.Event(), 'thread': Thread, 'interval_ms': int}
        self._registry = {}

    def is_playing(self, session_id: int) -> bool:
        return session_id in self._registry and not self._registry[session_id]['stop'].is_set()

    def start(self, session_id: int, timeline: DemoTimeline, interval_ms: int = 1000, max_position: Optional[int] = None):
        import threading
        from app import socketio

        # If already playing, restart with new interval
        self.stop(session_id)

        stop_evt = threading.Event()

        def _player():
            try:
                room = f'eve_session_{session_id}'
                # Import models here to avoid module import cycles at top-level
                from models import EveInterceptionSession

                while not stop_evt.is_set() and timeline.position < len(timeline):
                    if max_position is not None and timeline.position >= max_position:
                        break
                    event = timeline.next()
                    # Emit a generic step changed event and role-specific demo_event per-user
                    from uuid import uuid4

                    emit_id = str(uuid4())

                    step_event = {
                        'session_id': session_id,
                        'emit_id': emit_id,
                        'action': 'auto_step',
                        'current_step': timeline.position,
                        'total_steps': len(timeline),
                        'timestamp': datetime.utcnow().isoformat(),
                        'event': {
                            'sequence': event.sequence,
                            'event_type': event.event_type,
                            'phase': event.phase
                        }
                    }
                    if max_position is not None:
                        step_event['max_allowed_step'] = max_position
                    try:
                        # Detailed diagnostics: inspect Socket.IO manager and connected users
                        import logging
                        try:
                            from utils.websocket_events import connected_users
                        except Exception:
                            connected_users = {}

                        mgr = getattr(socketio.server, 'manager', None)
                        rooms_snapshot = None
                        try:
                            if mgr and hasattr(mgr, 'rooms'):
                                rooms_snapshot = mgr.rooms.get('/', {})
                        except Exception as _mgr_exc:
                            logging.getLogger('demo_engine').warning(f"Failed to read socketio.manager.rooms: {_mgr_exc}")

                        # Session room and participant member lists (best-effort)
                        try:
                            session_members = None
                            if rooms_snapshot is not None:
                                session_members = rooms_snapshot.get(room)
                            msg = f"[DEMO EMIT] session={session_id} room={room} session_members={session_members} connected_users={dict(connected_users)}"
                            logging.getLogger('demo_engine').info(msg)
                            # Also print to stdout so it appears in server console
                            print(msg)
                            # Append to debug file for post-mortem
                            try:
                                with open(r'D:\\Quantum_Encryption\\backend\\socketio_debug.log', 'a', encoding='utf-8') as fh:
                                    fh.write(f"[{datetime.utcnow().isoformat()}] {msg}\n")
                            except Exception:
                                pass
                        except Exception as _e:
                            logging.getLogger('demo_engine').warning(f"Failed to log session room members: {_e}")

                        socketio.emit('demo_step_changed', step_event, room=room, namespace='/')
                        # Broadcast a diagnostic event so connected clients (and test clients) can observe playback
                        try:
                            diag = {
                                'session_id': session_id,
                                'current_step': timeline.position,
                                'event_seq': event.sequence,
                                'phase': event.phase,
                                'note': 'playback_step_emitted'
                            }
                            socketio.emit('demo_diagnostic', diag, namespace='/')
                        except Exception:
                            pass
                        # Emit role-specific events to each participant room based on visibility
                        eve_session = EveInterceptionSession.query.get(session_id)
                        if eve_session:
                            participants = [
                                ('alice', eve_session.alice_user_id),
                                ('bob', eve_session.bob_user_id),
                                ('eve', eve_session.eve_user_id)
                            ]
                            # Full event dict to send (role-filtered below)
                            full_event = event.to_dict()
                            from utils.websocket_events import connected_users

                            for role_name, uid in participants:
                                if not uid:
                                    continue
                                # Determine visibility for this role
                                visibility = full_event.get('visibility', {}).get(role_name, 'none')
                                if visibility == 'none':
                                    continue

                                role_emit_id = str(uuid4())

                                role_event = {
                                    'session_id': session_id,
                                    'current_step': timeline.position,
                                    'emit_id': role_emit_id,
                                    'event': {
                                        'sequence': full_event['sequence'],
                                        'event_type': full_event['event_type'],
                                        'phase': full_event['phase'],
                                        'visibility': visibility,
                                        'your_perspective': full_event.get('perspectives', {}).get(role_name),
                                        'data': full_event.get('data') if visibility == 'full' else None,
                                        'explanation': full_event.get('explanation') if visibility == 'full' else None,
                                        'timestamp': full_event.get('timestamp')
                                    }
                                }
                                if max_position is not None:
                                    role_event['max_allowed_step'] = max_position
                                try:
                                    # Per-user diagnostics
                                    try:
                                        members = None
                                        if rooms_snapshot is not None:
                                            members = rooms_snapshot.get(f'user_{int(uid)}')
                                        msg = f"[DEMO EMIT] to user_{int(uid)} (session={session_id}) members={members} sid_for_uid={connected_users.get(int(uid))}"
                                        logging.getLogger('demo_engine').info(msg)
                                        print(msg)
                                        try:
                                            with open(r'D:\\Quantum_Encryption\\backend\\socketio_debug.log', 'a', encoding='utf-8') as fh:
                                                fh.write(f"[{datetime.utcnow().isoformat()}] {msg}\n")
                                        except Exception:
                                            pass
                                    except Exception:
                                        pass

                                    # Emit to user room (existing behavior)
                                    socketio.emit('demo_event', role_event, room=f'user_{int(uid)}', namespace='/')
                                    print(f"[Emit] demo_event emit_id={role_emit_id} to user_{int(uid)} room")

                                    # Fallback: emit directly to known SID for this user
                                    try:
                                        sid = connected_users.get(int(uid))
                                        if sid:
                                            socketio.emit('demo_event', role_event, to=sid, namespace='/')
                                            logging.getLogger('demo_engine').info(f"[DEMO EMIT] direct-to-sid emitted to {sid} for user_{int(uid)} emit_id={role_emit_id}")
                                            print(f"[Emit] demo_event emit_id={role_emit_id} direct-to-sid {sid} for user_{int(uid)}")
                                    except Exception:
                                        pass
                                except Exception:
                                    # ignore per-user emit failures
                                    pass
                    except Exception:
                        # ignore per-emit failures to keep playback running
                        pass

                    # Wait for interval or stop
                    socketio.sleep(interval_ms / 1000.0)
            except Exception:
                import traceback
                traceback.print_exc()
            finally:
                # Mark stopped
                stop_evt.set()

        thread = socketio.start_background_task(_player)
        self._registry[session_id] = {'stop': stop_evt, 'thread': thread, 'interval_ms': interval_ms}

    def stop(self, session_id: int):
        entry = self._registry.get(session_id)
        if not entry:
            return
        try:
            entry['stop'].set()
        except Exception:
            pass
        # Remove from registry
        self._registry.pop(session_id, None)


# Single global manager instance
playback_manager = PlaybackManager()
