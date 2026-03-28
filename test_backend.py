# test_backend.py
# Quick script to test backend API endpoints

import requests
import json

BASE_URL = "http://localhost:5000"

print("=" * 60)
print("🧪 TESTING QUANTUM ENCRYPTION BACKEND API")
print("=" * 60)

# Test 1: Health check
print("\n1️⃣ Testing health check...")
response = requests.get(f"{BASE_URL}/health")
print(f"   Status: {response.status_code}")
print(f"   Response: {response.json()}")

# Test 2: API root
print("\n2️⃣ Testing API root...")
response = requests.get(f"{BASE_URL}/")
print(f"   Status: {response.status_code}")
print(f"   Response: {json.dumps(response.json(), indent=2)}")

# Test 3: Register new user
print("\n3️⃣ Testing user registration...")
register_data = {
    "username": "alice",
    "email": "alice@quantum.test",
    "password": "password123"
}
response = requests.post(f"{BASE_URL}/api/auth/register", json=register_data)
print(f"   Status: {response.status_code}")
if response.status_code == 201:
    data = response.json()
    print(f"   ✅ User created: {data['user']['username']}")
    print(f"   Access token: {data['access_token'][:50]}...")
    alice_token = data['access_token']
else:
    print(f"   Response: {response.json()}")
    # If already exists, login instead
    if response.status_code == 409:
        print("\n   User exists, logging in...")
        login_data = {
            "username": "alice",
            "password": "password123"
        }
        response = requests.post(f"{BASE_URL}/api/auth/login", json=login_data)
        if response.status_code == 200:
            data = response.json()
            alice_token = data['access_token']
            print(f"   ✅ Logged in as: {data['user']['username']}")

# Test 4: Get current user
print("\n4️⃣ Testing get current user...")
headers = {"Authorization": f"Bearer {alice_token}"}
response = requests.get(f"{BASE_URL}/api/auth/me", headers=headers)
print(f"   Status: {response.status_code}")
if response.status_code == 200:
    user = response.json()['user']
    print(f"   ✅ Current user: {user['username']} ({user['email']})")

# Test 5: Generate RSA key pair
print("\n5️⃣ Testing RSA key generation...")
response = requests.post(
    f"{BASE_URL}/api/keys/generate-rsa",
    json={"keySize": 2048},
    headers=headers
)
print(f"   Status: {response.status_code}")
if response.status_code == 200:
    data = response.json()
    print(f"   ✅ RSA key pair generated")
    print(f"   Public key preview: {data['publicKey'][:80]}...")
    print(f"   Quantum metadata: {data['quantumMetadata']['entropy_bits_generated']} bits of entropy")

# Test 6: Generate QKD key
print("\n6️⃣ Testing QKD key generation...")
response = requests.post(
    f"{BASE_URL}/api/keys/generate-qkd",
    json={"keyLength": 256},
    headers=headers
)
print(f"   Status: {response.status_code}")
if response.status_code == 200:
    data = response.json()
    print(f"   ✅ QKD key generated")
    print(f"   Key preview: {data['sharedKey'][:50]}...")
    print(f"   Error rate: {data['metadata']['error_rate']:.2%}")

# Test 7: Generate entanglement keys
print("\n7️⃣ Testing entanglement key generation...")
response = requests.post(
    f"{BASE_URL}/api/keys/generate-entanglement",
    json={"keySize": 256},
    headers=headers
)
print(f"   Status: {response.status_code}")
if response.status_code == 200:
    data = response.json()
    print(f"   ✅ Entangled key pair generated")
    print(f"   Alice key preview: {data['aliceKey'][:50]}...")
    print(f"   Bob key preview: {data['bobKey'][:50]}...")
    print(f"   Correlation: {data['entanglementMetadata']['correlation']:.2%}")

# Test 8: Get all keys
print("\n8️⃣ Testing get user keys...")
response = requests.get(f"{BASE_URL}/api/keys/my-keys", headers=headers)
print(f"   Status: {response.status_code}")
if response.status_code == 200:
    data = response.json()
    print(f"   ✅ Retrieved {data['count']} keys")
    for key in data['keys'][:3]:  # Show first 3
        print(f"      - {key['key_name']} ({key['key_type']})")

print("\n" + "=" * 60)
print("✅ ALL TESTS COMPLETED!")
print("=" * 60)
