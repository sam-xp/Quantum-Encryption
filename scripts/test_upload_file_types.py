"""scripts/test_upload_file_types.py

Quick probe for allowed file types on /api/files/upload using quantum_provenance.
Run:
  D:/Quantum_Encryption/venv/Scripts/python.exe D:/Quantum_Encryption/scripts/test_upload_file_types.py
"""

from __future__ import annotations

import io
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


def upload(name: str, content: bytes, token: str) -> tuple[int, dict]:
    files = {"file": (name, io.BytesIO(content), "application/octet-stream")}
    data = {
        "quantum_provenance": "true",
        "quantum_variant": "bb84",
        "quantum_channel_noise": "0.02",
    }
    r = requests.post(
        f"{BASE_URL}/api/files/upload",
        headers=auth_headers(token),
        files=files,
        data=data,
        timeout=60,
    )
    try:
        return r.status_code, r.json()
    except Exception:
        return r.status_code, {"raw": r.text}


def main() -> None:
    alice = register_or_login("alice_upload_probe", "password123", "alice_upload_probe@quantum.test")
    cases = [
        ("probe.txt", b"HELLO TXT"),
        ("probe.pdf", b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<<>>\nendobj\n"),
        ("probe.docx", b"PK\x03\x04\x14\x00\x00\x00\x00\x00"),
    ]
    for name, content in cases:
        status, payload = upload(name, content, alice.token)
        print(f"{name}: {status}")
        print(_pretty(payload))


if __name__ == "__main__":
    main()
