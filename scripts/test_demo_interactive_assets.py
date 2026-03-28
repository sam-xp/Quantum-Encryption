"""scripts/test_demo_interactive_assets.py

Interactive flow test focusing on message + file transfer visibility.

This script:
- registers/logins alice, bob, eve
- creates an Eve demo session
- runs demo (simulation computed but still interactive)
- Alice shares message + file (QKD-based share)
- Bob downloads decrypted file (should succeed)
- Eve attempts to download decrypted file (should be forbidden)
- Completes required actions and verifies completion

Run:
  D:/Quantum_Encryption/venv/Scripts/python.exe D:/Quantum_Encryption/scripts/test_demo_interactive_assets.py
"""

from __future__ import annotations

import io
import json
import time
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


def get_status(session_id: int, who: UserSession) -> dict:
    rs = requests.get(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/status",
        headers=auth_headers(who.token),
        timeout=30,
    )
    rs.raise_for_status()
    return rs.json()


def upload_file(alice: UserSession) -> dict:
    content = b"HELLO QUANTUM FILE\nThis is a demo payload."
    files = {"file": ("demo.txt", io.BytesIO(content), "text/plain")}
    data = {
        "quantum_provenance": "true",
        "quantum_variant": "bb84",
        "quantum_channel_noise": "0.02",
    }
    r = requests.post(
        f"{BASE_URL}/api/files/upload",
        headers=auth_headers(alice.token),
        files=files,
        data=data,
        timeout=60,
    )
    r.raise_for_status()
    payload = r.json()
    return {"content": content, "file": payload.get("file") or {}}


def share_file(alice: UserSession, file_id: int, bob_username: str) -> dict:
    r = requests.post(
        f"{BASE_URL}/api/files/share",
        headers=auth_headers(alice.token),
        json={
            "file_id": file_id,
            "recipient_username": bob_username,
            "quantum_options": {"qkd_variant": "bb84", "channel_noise": 0.02},
        },
        timeout=60,
    )
    r.raise_for_status()
    return r.json()


def download_file(user: UserSession, file_id: int) -> bytes:
    r = requests.get(
        f"{BASE_URL}/api/files/download/{file_id}",
        headers=auth_headers(user.token),
        timeout=60,
    )
    return r


def get_shared_files(user: UserSession) -> list:
    r = requests.get(
        f"{BASE_URL}/api/files/shared-files",
        headers=auth_headers(user.token),
        timeout=30,
    )
    r.raise_for_status()
    payload = r.json()
    return payload.get("files") or payload.get("shared_files") or []


def main() -> None:
    print("=" * 70)
    print("🧪 Demo Interactive Assets Test")
    print("=" * 70)

    alice = register_or_login("alice_demo_assets", "password123", "alice_demo_assets@quantum.test")
    bob = register_or_login("bob_demo_assets", "password123", "bob_demo_assets@quantum.test")
    eve = register_or_login("eve_demo_assets", "password123", "eve_demo_assets@quantum.test")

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

    # Wait for interactive phase
    t0 = time.time()
    while time.time() - t0 < 20:
        s = get_status(session_id, alice)
        ds = s.get("demo_state") or {}
        if s.get("status") == "active" and ds.get("phase") in ("running", "awaiting_actions"):
            break
        time.sleep(0.5)

    print("📊 Status after run:")
    print(_pretty({"status": s.get("status"), "demo_state": s.get("demo_state")}))

    # Prepare qubits
    ra = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "prepare_qubits", "data": {"note": "prepared"}},
        headers=auth_headers(alice.token),
        timeout=30,
    )
    ra.raise_for_status()
    print("✅ Alice prepared qubits")

    # Encrypt message
    ra = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "encrypt_message", "data": {"message": "HELLO-QUANTUM"}},
        headers=auth_headers(alice.token),
        timeout=30,
    )
    ra.raise_for_status()
    print("✅ Alice encrypted message")

    # Transmit qubits
    ra = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "transmit_qubits", "data": {"note": "transmitted"}},
        headers=auth_headers(alice.token),
        timeout=30,
    )
    ra.raise_for_status()
    print("✅ Alice transmitted qubits")

    # Upload + share file to Bob
    uploaded = upload_file(alice)
    file_id = uploaded["file"].get("id")
    if not file_id:
        raise SystemExit("❌ Upload did not return file id")
    print(f"✅ Uploaded file id={file_id}")

    share_resp = share_file(alice, file_id, bob.username)
    print("✅ File shared:", _pretty(share_resp))

    # Record demo action for file share
    ra = requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={
            "action": "share_file",
            "data": {
                "file_id": share_resp.get("file_id") or file_id,
                "filename": share_resp.get("filename") or (uploaded["file"].get("original_filename") or "demo.txt"),
                "recipient": bob.username,
            },
        },
        headers=auth_headers(alice.token),
        timeout=30,
    )
    ra.raise_for_status()
    print("✅ Demo share_file action posted")

    # Bob downloads decrypted file (should succeed)
    shared_file_id = share_resp.get("file_id")
    if not shared_file_id:
        shared_files = get_shared_files(bob)
        for f in shared_files:
            if f.get("original_filename") == (uploaded["file"].get("original_filename") or "demo.txt"):
                shared_file_id = f.get("id")
                break
    if not shared_file_id:
        raise SystemExit("❌ Bob shared file not found in shared-files list")

    rb = download_file(bob, shared_file_id)
    if rb.status_code != 200:
        raise SystemExit(f"❌ Bob download failed: {rb.status_code} {rb.text}")
    if uploaded["content"] not in rb.content:
        raise SystemExit("❌ Bob download content mismatch")
    print("✅ Bob downloaded decrypted file")

    # Eve attempts to download decrypted file (should be forbidden)
    re = download_file(eve, shared_file_id)
    if re.status_code == 200:
        raise SystemExit("❌ Eve should not be able to download decrypted file")
    print(f"✅ Eve download blocked as expected ({re.status_code})")

    # Required actions: Bob measure + Alice reveal bases
    requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "bob_measure", "data": {"note": "measured"}},
        headers=auth_headers(bob.token),
        timeout=30,
    ).raise_for_status()
    requests.post(
        f"{BASE_URL}/api/quantum/eve/demo/{session_id}/action",
        json={"action": "reveal_bases", "data": {"note": "revealed"}},
        headers=auth_headers(alice.token),
        timeout=30,
    ).raise_for_status()

    # Wait for completion
    t0 = time.time()
    while time.time() - t0 < 20:
        s = get_status(session_id, alice)
        if s.get("status") == "completed":
            break
        time.sleep(0.5)

    s_final = get_status(session_id, alice)
    if s_final.get("status") != "completed":
        raise SystemExit("❌ Demo did not complete")

    print("✅ Demo completed")


if __name__ == "__main__":
    main()
