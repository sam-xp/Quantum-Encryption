# utils/key_manager.py
# Quantum key generation and management utilities

import sys
import os
sys.path.append(os.path.dirname(os.path.dirname(__file__)))

from quantum_protocols import BB84Protocol, QuantumEntanglementKey
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.backends import default_backend
from qiskit import QuantumCircuit
from qiskit_aer import AerSimulator
import numpy as np
import time
import hashlib


def generate_quantum_random_bits(num_bits=256):
    """Generate quantum random bits using Qiskit"""
    print(f"Generating {num_bits} quantum random bits...")
    simulator = AerSimulator()
    
    num_qubits = min(8, num_bits)
    circuit = QuantumCircuit(num_qubits, num_qubits)
    
    # Create superposition and entanglement
    for i in range(num_qubits):
        circuit.h(i)
    
    for i in range(num_qubits - 1):
        circuit.cx(i, i + 1)
    
    # Add rotation gates
    for i in range(num_qubits):
        circuit.ry(np.pi * (i + 1) / num_qubits, i)
    
    circuit.measure_all()
    
    random_bits = []
    repetitions = (num_bits + num_qubits - 1) // num_qubits
    
    for _ in range(repetitions):
        job = simulator.run(circuit, shots=1)
        result = job.result()
        counts = result.get_counts()
        
        if counts:
            bits = list(counts.keys())[0]
            clean_bits = ''.join(c for c in bits if c in '01')
            random_bits.extend([int(b) for b in clean_bits])
    
    return random_bits[:num_bits]


def generate_quantum_seeded_rsa(key_size=2048):
    """
    Generate RSA key pair with quantum-seeded entropy
    
    Uses quantum random bits to seed the OpenSSL CSPRNG directly,
    providing cryptographically secure random number generation.
    
    Returns:
        tuple: (private_key_pem, public_key_pem, metadata)
    """
    print(f"Generating quantum-seeded RSA-{key_size} key pair...")
    
    # Generate quantum random bits for entropy
    quantum_bits = generate_quantum_random_bits(256)
    
    # Convert bits to bytes for entropy injection
    quantum_bytes = bytes([int(''.join(map(str, quantum_bits[i:i+8])), 2) 
                          for i in range(0, len(quantum_bits), 8)])
    
    # Inject quantum entropy into OpenSSL's CSPRNG
    # This is the cryptographically secure way to add entropy
    from cryptography.hazmat.backends.openssl import backend as openssl_backend
    openssl_backend._lib.RAND_add(quantum_bytes, len(quantum_bytes), float(len(quantum_bits)))
    
    # Generate RSA key pair (now uses quantum-enhanced entropy pool)
    private_key = rsa.generate_private_key(
        public_exponent=65537,
        key_size=key_size,
        backend=default_backend()
    )
    
    # Serialize private key
    private_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption()
    )
    
    # Serialize public key
    public_key = private_key.public_key()
    public_pem = public_key.public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo
    )
    
    # Create metadata
    entropy_hash = hashlib.sha256(''.join(map(str, quantum_bits)).encode()).hexdigest()
    
    metadata = {
        'protocol': 'quantum_seeded_rsa',
        'key_size': key_size,
        'entropy_bits_generated': len(quantum_bits),
        'quantum_source': 'qiskit_simulator',
        'entropy_hash': entropy_hash,
        'generation_timestamp': time.time()
    }
    
    print(f"RSA key pair generated with quantum entropy")
    
    return private_pem, public_pem, metadata


def generate_qkd_key(key_length=256):
    """
    Generate QKD shared key using BB84 protocol
    
    Returns:
        tuple: (shared_key_hex, metadata)
    """
    print(f"Generating QKD key using BB84 protocol ({key_length} bits)...")
    
    bb84 = BB84Protocol(key_length=key_length)
    shared_key_bytes, metadata = bb84.generate_qkd_key()
    
    # Convert bytes to hex string for storage
    shared_key_hex = shared_key_bytes.hex()
    
    print(f"QKD key generated: {len(shared_key_bytes)} bytes, error rate: {metadata.get('estimated_error_rate', 0):.2%}")
    
    return shared_key_hex, metadata


def generate_entanglement_keys(key_size=256):
    """
    Generate entangled key pair
    
    Returns:
        tuple: (alice_key, bob_key, metadata)
    """
    print(f"Generating entangled key pair ({key_size} bits)...")
    
    entanglement = QuantumEntanglementKey()
    alice_key, bob_key = entanglement.generate_entangled_keypair(key_size)
    
    # Convert to bytes
    alice_key_bytes = entanglement.keys_to_bytes(alice_key)
    bob_key_bytes = entanglement.keys_to_bytes(bob_key)
    
    # Calculate correlation
    correlation = sum(1 for a, b in zip(alice_key, bob_key) if a == b) / len(alice_key)
    
    metadata = {
        'protocol': 'quantum_entanglement',
        'key_size': key_size,
        'correlation': correlation,
        'generation_timestamp': time.time(),
        'quantum_source': 'bell_state_simulation'
    }
    
    print(f"Entangled keys generated with {correlation:.2%} correlation")
    
    return alice_key_bytes, bob_key_bytes, metadata


def bytes_to_hex(data):
    """Convert bytes to hex string"""
    return data.hex()


def hex_to_bytes(hex_string):
    """Convert hex string to bytes"""
    return bytes.fromhex(hex_string)
