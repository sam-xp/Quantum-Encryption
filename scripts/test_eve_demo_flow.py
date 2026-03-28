"""scripts/test_eve_demo_flow.py

End-to-end sanity test for the multi-window Eve demo API/state machine.

This script:
- registers/logins alice, bob, eve
- alice starts a demo session
- bob/eve join
- alice runs
- required actions are posted by their respective roles
- verifies demo transitions to completed and returns role-specific results

Run:
  D:/Quantum_Encryption/venv/Scripts/python.exe D:/Quantum_Encryption/scripts/test_eve_demo_flow.py

Note: This does NOT test Socket.IO delivery; it validates HTTP/state.
"""

from __future__ import annotations

import time
import json
from dataclasses import dataclass

import requests

BASE_URL = "http://localhost:5000"


@dataclass
class UserSession:
    username: str
    password: str
    email: str
    token: str


def _pretty(obj) -> str:
    return json.dumps(obj, indent=2, sort_keys=True)


def register_or_login(username: str, password: str, email: str) -> UserSession:
    r = requests.post(
        f"{BASE_URL}/api/auth/register",
        json={"username": username, "email": email, "password": password},
        timeout=20,
    )
    if r.status_code == 201:
        data = r.json()
        return UserSession(username=username, password=password, email=email, token=data["access_token"])

    if r.status_code in (400, 409):
        r2 = requests.post(
            f"{BASE_URL}/api/auth/login",
            json={"username": username, "password": password},
            timeout=20,
        )
        r2.raise_for_status()
        data = r2.json()
        return UserSession(username=username, password=password, email=email, token=data["access_token"])

    r.raise_for_status()
    raise RuntimeError("unreachable")


def auth_headers(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def main() -> None:
    print("=" * 70)
    print("🧪 Eve Demo HTTP Flow Test")
    print("=" * 70)

    alice = register_or_login("alice_demo", "password123", "alice_demo@quantum.test")
    bob = register_or_login("bob_demo", "password123", "bob_demo@quantum.test")
    eve = register_or_login("eve_demo", "password123", "eve_demo@quantum.test")

    print("✅ Users ready:", alice.username, bob.username, eve.username)

    # Start session as Alice
    r = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/start",
        json={"role": "alice", "interception_rate": 0.5},
        headers=auth_headers(alice.token),
        timeout=30,
    )
    r.raise_for_status()
    start = r.json()
    session_id = start["session_id"]
    session_code = start["session_code"]
    print(f"✅ Started session: id={session_id} code={session_code}")

    # Join as Bob & Eve
    for who, role in [(bob, "bob"), (eve, "eve")]:
        rj = requests.post(
            f"{BASE_URL}/api/quantum/eve/demo/join",
            json={"session_code": session_code, "role": role},
            headers=auth_headers(who.token),
            timeout=30,
        )
        rj.raise_for_status()
        print(f"✅ {who.username} joined as {role}")

    # Run as Alice (host)
    rr = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/run",
        json={"interception_rate": 0.5, "key_length": 128, "channel_noise": 0.02},
        headers=auth_headers(alice.token),
        timeout=120,
    )
    rr.raise_for_status()
    print("✅ Run requested")

    # Poll status until simulation_ready is reflected via demo_state/phase
    def get_status(who: UserSession):
        rs = requests.get(
            f"{BASE_URL}/api/quantum/eve/demo/{session_id}/status",
            headers=auth_headers(who.token),
            timeout=30,
        )
        rs.raise_for_status()
        return rs.json()

    t0 = time.time()
    last = None
    while time.time() - t0 < 15:
        last = get_status(alice)
        if last.get("demo_state"):
            ds = last["demo_state"]
            if ds.get("phase") in ("awaiting_actions", "running") and last.get("status") == "active":
                break
        time.sleep(0.5)

    print("📊 Status after run:")
    print(_pretty({"status": last.get("status"), "demo_state": last.get("demo_state")}))

    # Required actions
    # Alice shares message and reveals bases, Bob measures. Eve intercept is optional.
    actions = [
        (alice, {"action": "share_message", "data": {"message": "HELLO-QUANTUM"}}),
        (bob, {"action": "bob_measure", "data": {"note": "measured"}}),
        (eve, {"action": "eve_intercept", "data": {"note": "intercepted"}}),
        (alice, {"action": "reveal_bases", "data": {"note": "revealed"}}),
    ]

    for who, body in actions:
        ra = requests.post(
            f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
            json=body,
            headers=auth_headers(who.token),
            timeout=30,
        )
        ra.raise_for_status()
        print(f"✅ Action posted: {who.username} -> {body['action']}")

    # Poll until completed
    t0 = time.time()
    while time.time() - t0 < 20:
        s = get_status(alice)
        if s.get("status") == "completed":
            break
        time.sleep(0.5)

    s_alice = get_status(alice)
    s_bob = get_status(bob)
    s_eve = get_status(eve)

    print("\n🏁 Final statuses:")
    print("Alice:", s_alice.get("status"), "phase:", (s_alice.get("demo_state") or {}).get("phase"))
    print("Bob:  ", s_bob.get("status"), "phase:", (s_bob.get("demo_state") or {}).get("phase"))
    print("Eve:  ", s_eve.get("status"), "phase:", (s_eve.get("demo_state") or {}).get("phase"))

    # Ensure role-specific result exists when completed
    for label, st in [("alice", s_alice), ("bob", s_bob), ("eve", s_eve)]:
        ds = st.get("demo_state") or {}
        res = ds.get("result")
        if st.get("status") != "completed":
            raise SystemExit(f"❌ Expected completed status for {label}")
        if not isinstance(res, dict):
            raise SystemExit(f"❌ Missing demo_state.result for {label}")
        if res.get("role") != label:
            raise SystemExit(f"❌ Wrong role in result for {label}: {res.get('role')}")

    print("\n✅ Eve Demo HTTP flow looks good.")


if __name__ == "__main__":
    main()
