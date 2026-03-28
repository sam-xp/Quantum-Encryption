#!/usr/bin/env python3
"""
Test script for PQC Hybrid Encryption
Tests the complete PQC hybrid encryption system
"""

import os
import sys

# Add backend directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'backend'))

from pqc_hybrid import KyberKEMSimulation, HybridPQCEncryption
from Crypto.PublicKey import RSA
from Crypto.Random import get_random_bytes
import time

def test_kyber_kem():
    """Test Kyber KEM simulation"""
    print("=" * 60)
    print("TEST 1: Kyber KEM Simulation")
    print("=" * 60)
    
    kyber = KyberKEMSimulation()
    
    # Generate keypair
    print("\n1. Generating Kyber keypair...")
    public_key, secret_key = kyber.generate_keypair()
    print(f"   ✓ Public key size: {len(public_key)} bytes")
    print(f"   ✓ Secret key size: {len(secret_key)} bytes")
    
    # Encapsulate
    print("\n2. Encapsulating shared secret...")
    ciphertext, shared_secret_sender = kyber.encapsulate(public_key)
    print(f"   ✓ Shared secret: {len(shared_secret_sender)} bytes")
    print(f"   ✓ Ciphertext: {len(ciphertext)} bytes")
    print(f"   ✓ Shared secret (hex): {shared_secret_sender.hex()[:64]}...")
    
    # Decapsulate
    print("\n3. Decapsulating shared secret...")
    shared_secret_receiver = kyber.decapsulate(secret_key, ciphertext)
    print(f"   ✓ Recovered secret: {len(shared_secret_receiver)} bytes")
    print(f"   ✓ Recovered secret (hex): {shared_secret_receiver.hex()[:64]}...")
    
    # Verify
    if shared_secret_sender == shared_secret_receiver:
        print("\n   ✅ SUCCESS: Shared secrets match!")
    else:
        print("\n   ❌ FAILURE: Shared secrets do NOT match!")
        return False
    
    return True


def test_hybrid_encryption():
    """Test hybrid RSA + QKD + PQC encryption"""
    print("\n" + "=" * 60)
    print("TEST 2: Triple-Layer Hybrid Encryption")
    print("=" * 60)
    
    # Generate test keys
    print("\n1. Generating test keys...")
    
    # RSA keypair
    rsa_key = RSA.generate(2048)
    rsa_public_pem = rsa_key.publickey().export_key()
    rsa_private_pem = rsa_key.export_key()
    print(f"   ✓ RSA-2048 keypair generated")
    
    # QKD key (simulated BB84 result)
    qkd_key = get_random_bytes(32)  # 256-bit
    print(f"   ✓ QKD key generated: {len(qkd_key)} bytes")
    
    # Kyber keypair
    pqc_system = HybridPQCEncryption()
    kyber_public, kyber_secret = pqc_system.generate_pqc_keypair()
    print(f"   ✓ Kyber keypair generated")
    
    # Test data
    test_data = b"This is a secret message that needs post-quantum protection!" * 100
    print(f"\n2. Test data: {len(test_data)} bytes")
    
    # Encrypt
    print("\n3. Encrypting with hybrid scheme...")
    start_time = time.time()
    result = pqc_system.encrypt_file_hybrid(
        file_data=test_data,
        rsa_public_key=rsa_public_pem,
        qkd_shared_key=qkd_key,
        kyber_public_key=kyber_public
    )
    encrypt_time = time.time() - start_time
    
    encrypted_data = result['encrypted_data']
    rsa_enc_key = result['rsa_encrypted_key']
    kyber_ct = result['kyber_ciphertext']
    mac = result['mac']
    iv = result['iv']
    
    print(f"   ✓ Encryption completed in {encrypt_time:.3f}s")
    print(f"   ✓ Encrypted data: {len(encrypted_data)} bytes")
    print(f"   ✓ Kyber ciphertext: {len(kyber_ct)} bytes")
    print(f"   ✓ MAC: {mac.hex()[:32]}...")
    
    # Decrypt
    print("\n4. Decrypting with hybrid scheme...")
    start_time = time.time()
    decrypted_data = pqc_system.decrypt_file_hybrid(
        encrypted_data=encrypted_data,
        rsa_private_key=rsa_private_pem,
        rsa_encrypted_key=rsa_enc_key,
        qkd_shared_key=qkd_key,
        kyber_secret_key=kyber_secret,
        kyber_ciphertext=kyber_ct,
        mac=mac,
        iv=iv
    )
    decrypt_time = time.time() - start_time
    
    print(f"   ✓ Decryption completed in {decrypt_time:.3f}s")
    print(f"   ✓ Decrypted data: {len(decrypted_data)} bytes")
    
    # Verify
    if decrypted_data == test_data:
        print("\n   ✅ SUCCESS: Data integrity verified!")
    else:
        print("\n   ❌ FAILURE: Decrypted data does NOT match original!")
        return False
    
    return True


def test_tampering_detection():
    """Test MAC tampering detection"""
    print("\n" + "=" * 60)
    print("TEST 3: Tampering Detection")
    print("=" * 60)
    
    # Generate test setup
    rsa_key = RSA.generate(2048)
    rsa_public_pem = rsa_key.publickey().export_key()
    rsa_private_pem = rsa_key.export_key()
    qkd_key = get_random_bytes(32)
    
    pqc_system = HybridPQCEncryption()
    kyber_public, kyber_secret = pqc_system.generate_pqc_keypair()
    
    test_data = b"Original secret message"
    
    # Encrypt
    result = pqc_system.encrypt_file_hybrid(
        file_data=test_data,
        rsa_public_key=rsa_public_pem,
        qkd_shared_key=qkd_key,
        kyber_public_key=kyber_public
    )
    
    encrypted_data = result['encrypted_data']
    rsa_enc_key = result['rsa_encrypted_key']
    kyber_ct = result['kyber_ciphertext']
    mac = result['mac']
    iv = result['iv']
    
    print("\n1. Testing with correct MAC...")
    try:
        decrypted = pqc_system.decrypt_file_hybrid(
            encrypted_data=encrypted_data,
            rsa_private_key=rsa_private_pem,
            rsa_encrypted_key=rsa_enc_key,
            qkd_shared_key=qkd_key,
            kyber_secret_key=kyber_secret,
            kyber_ciphertext=kyber_ct,
            mac=mac,
            iv=iv
        )
        print("   ✓ Decryption succeeded")
    except ValueError as e:
        print(f"   ❌ Unexpected error: {e}")
        return False
    
    print("\n2. Testing with tampered MAC...")
    # Tamper with MAC
    tampered_mac = bytearray(mac)
    tampered_mac[0] ^= 0xFF  # Flip bits
    tampered_mac = bytes(tampered_mac)
    
    try:
        decrypted = pqc_system.decrypt_file_hybrid(
            encrypted_data=encrypted_data,
            rsa_private_key=rsa_private_pem,
            rsa_encrypted_key=rsa_enc_key,
            qkd_shared_key=qkd_key,
            kyber_secret_key=kyber_secret,
            kyber_ciphertext=kyber_ct,
            mac=tampered_mac,
            iv=iv
        )
        print("   ❌ FAILURE: Tampering not detected!")
        return False
    except ValueError as e:
        print(f"   ✅ SUCCESS: Tampering detected: {e}")
    
    return True


def main():
    """Run all tests"""
    print("\n" + "=" * 60)
    print("PQC HYBRID ENCRYPTION TEST SUITE")
    print("=" * 60)
    
    tests = [
        ("Kyber KEM", test_kyber_kem),
        ("Hybrid Encryption", test_hybrid_encryption),
        ("Tampering Detection", test_tampering_detection),
    ]
    
    results = []
    for name, test_func in tests:
        try:
            result = test_func()
            results.append((name, result))
        except Exception as e:
            print(f"\n❌ Test '{name}' crashed: {e}")
            import traceback
            traceback.print_exc()
            results.append((name, False))
    
    # Summary
    print("\n" + "=" * 60)
    print("TEST SUMMARY")
    print("=" * 60)
    
    passed = sum(1 for _, result in results if result)
    total = len(results)
    
    for name, result in results:
        status = "✅ PASS" if result else "❌ FAIL"
        print(f"{status}: {name}")
    
    print(f"\nResults: {passed}/{total} tests passed")
    
    if passed == total:
        print("\n🎉 All tests passed! PQC hybrid encryption is working correctly.")
        return 0
    else:
        print(f"\n⚠️ {total - passed} test(s) failed.")
        return 1


if __name__ == "__main__":
    exit(main())
