import sys
sys.path.insert(0, 'D:\\Quantum_Encryption\\backend')
from app import app, db
from models import EveInterceptionSession

with app.app_context():
    s = EveInterceptionSession.query.order_by(EveInterceptionSession.id.desc()).first()
    if s:
        print(f"Session {s.id}:")
        print(f"  status={s.status}")
        print(f"  qber_observed={s.qber_observed}")
        print(f"  eve_detected={s.eve_detected}")
        print(f"  interception_rate={s.interception_rate}")
        log = s.get_log()
        if log:
            state = log.get("demo_state", {})
            msg = state.get('message', '')
            print(f"  message={msg[:150] if msg else 'NONE'}")
            print(f"  phase={state.get('phase', '')}")
            completed_actions = state.get("completed_actions", {}) or {}
            print(f"  completed_actions={list(completed_actions.keys())}")
            print(f"  file_info={state.get('file_info', 'NONE')}")
    else:
        print("No sessions found")
