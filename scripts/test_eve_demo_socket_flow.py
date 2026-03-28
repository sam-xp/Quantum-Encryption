"""scripts/test_eve_demo_socket_flow.py

Validates Socket.IO delivery for the Eve demo.

It starts a session via HTTP and uses a python-socketio client to confirm that
`eve_demo_state` events arrive (including role-specific `result` on completion).

Run:
  D:/Quantum_Encryption/venv/Scripts/python.exe D:/Quantum_Encryption/scripts/test_eve_demo_socket_flow.py
"""

from __future__ import annotations

import time
from dataclasses import dataclass

import requests
import socketio

BASE_URL = "http://localhost:5000"


@dataclass
class UserSession:
    username: str
    password: str
    email: str
    token: str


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
    print("🧪 Eve Demo Socket.IO Flow Test")
    print("=" * 70)

    alice = register_or_login("alice_sock", "password123", "alice_sock@quantum.test")
    bob = register_or_login("bob_sock", "password123", "bob_sock@quantum.test")
    eve = register_or_login("eve_sock", "password123", "eve_sock@quantum.test")

    # Start + join via HTTP
    start = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/start",
        json={"role": "alice", "interception_rate": 0.5},
        headers=auth_headers(alice.token),
        timeout=30,
    )
    start.raise_for_status()
    s = start.json()
    session_id = s["session_id"]
    session_code = s["session_code"]
    print(f"✅ Started session: {session_id} ({session_code})")

    for who, role in [(bob, "bob"), (eve, "eve")]:
        rj = requests.post(
            f"{BASE_URL}/api/quantum/eve/demo/join",
            json={"session_code": session_code, "role": role},
            headers=auth_headers(who.token),
            timeout=30,
        )
        rj.raise_for_status()

    # Socket client for Bob
    received_states: list[dict] = []
    received_test_emits: list[dict] = []

    sio = socketio.Client(logger=False, engineio_logger=False)

    @sio.event
    def connect():
        print("✅ socket connected")
        sio.emit("join_eve_session", {"session_id": session_id})

    @sio.on("connected")
    def on_connected(payload):
        print("📨 connected:", payload)

    @sio.on("eve_session_joined")
    def on_session_joined(payload):
        print("📨 eve_session_joined:", payload)

    def _on_any_test_emit(event_name: str, payload):
        received_test_emits.append({"event": event_name, "payload": payload})
        print(f"📨 {event_name}:", payload)

    @sio.on("test_session_emit")
    def on_test_session_emit(payload):
        _on_any_test_emit("test_session_emit", payload)

    @sio.on("test_room_emit")
    def on_test_room_emit(payload):
        _on_any_test_emit("test_room_emit", payload)

    @sio.on("test_direct_emit")
    def on_test_direct_emit(payload):
        _on_any_test_emit("test_direct_emit", payload)

    @sio.on("test_broadcast_all")
    def on_test_broadcast_all(payload):
        _on_any_test_emit("test_broadcast_all", payload)

    @sio.on("eve_demo_state")
    def on_state(payload):
        # Keep a small rolling buffer
        received_states.append(payload)
        if len(received_states) > 50:
            del received_states[:-50]
        status = payload.get("status")
        phase = payload.get("phase")
        has_result = isinstance(payload.get("result"), dict)
        print(f"📨 eve_demo_state: status={status} phase={phase} result={has_result}")

    sio.connect(
        "http://localhost:5000/",
        auth={"token": bob.token},
        transports=["polling", "websocket"],
        wait_timeout=10,
    )

    @sio.on("test_eve_event")
    def on_test_eve_event(payload):
        _on_any_test_emit("test_eve_event", payload)

    @sio.on("eve_demo_participant_joined")
    def on_participant_joined(payload):
        _on_any_test_emit("eve_demo_participant_joined", payload)

    @sio.on("test_broadcast")
    def on_test_broadcast(payload):
        _on_any_test_emit("test_broadcast", payload)

    # Give polling transport a moment to settle, then verify we can receive a server emit.
    time.sleep(0.75)
    resp = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/test-emit",
        headers=auth_headers(bob.token),
        timeout=30,
    )
    try:
        print("🔁 test-emit response:", resp.status_code, resp.json())
    except Exception:
        print("🔁 test-emit raw response:", resp.status_code, resp.text)
    resp.raise_for_status()

    deadline = time.time() + 15
    while time.time() < deadline and not received_test_emits:
        time.sleep(0.1)
    if not received_test_emits:
        sio.disconnect()
        raise SystemExit("❌ Did not receive test_session_emit; Socket.IO room join/auth likely broken")

    # Run via HTTP
    rr = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/run",
        json={"interception_rate": 0.5, "key_length": 128, "channel_noise": 0.02},
        headers=auth_headers(alice.token),
        timeout=120,
    )
    rr.raise_for_status()

    time.sleep(0.5)

    # Actions
    requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "share_message", "data": {"message": "HELLO"}},
        headers=auth_headers(alice.token),
        timeout=30,
    ).raise_for_status()

    time.sleep(0.5)

    requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "bob_measure", "data": {}},
        headers=auth_headers(bob.token),
        timeout=30,
    ).raise_for_status()

    time.sleep(0.5)

    requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "reveal_bases", "data": {}},
        headers=auth_headers(alice.token),
        timeout=30,
    ).raise_for_status()

    # Wait up to 60s for a completed state w/ result (playback can be slow)
    deadline = time.time() + 60
    ok = False
    while time.time() < deadline:
        for payload in reversed(received_states):
            if payload.get("status") == "completed" and isinstance(payload.get("result"), dict):
                ok = True
                break
        if ok:
            break
        time.sleep(0.1)

    sio.disconnect()

    if not ok:
        raise SystemExit("❌ Did not receive completed eve_demo_state w/ result over Socket.IO")

    print("✅ Received completed eve_demo_state w/ role-specific result over Socket.IO")


if __name__ == "__main__":
    main()
