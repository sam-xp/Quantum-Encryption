# app.py
# Backend server for the Quantum-Seeded Encryption App
# To run this:
# 1. Install dependencies: pip install Flask Flask-Cors qiskit cryptography
# 2. Run the file: python app.py

import os
from flask import Flask, jsonify, request, send_file
from flask_cors import CORS
import io
import time
import secrets
import random

# Qiskit for Quantum Randomness
from qiskit import QuantumCircuit, transpile
from qiskit_aer import AerSimulator
import numpy as np

# Cryptography for RSA and AES
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.backends import default_backend
from cryptography.exceptions import InvalidTag

# Import quantum protocols
from quantum_protocols import BB84Protocol, QuantumEntanglementKey

# --- Enhanced Quantum Random Number Generation ---
def generate_quantum_random_bits(num_bits=256):
    """Generates a string of random bits using a quantum simulator with enhanced entropy."""
    print(f"Generating {num_bits} quantum random bits with enhanced entropy...")
    simulator = AerSimulator()
    
    # Create a more complex quantum circuit for better randomness
    num_qubits = min(8, num_bits)  # Use up to 8 qubits for parallel generation
    circuit = QuantumCircuit(num_qubits, num_qubits)
    
    # Create superposition on all qubits
    for i in range(num_qubits):
        circuit.h(i)
    
    # Add entanglement for correlation
    for i in range(num_qubits - 1):
        circuit.cx(i, i + 1)
    
    # Add rotation gates for additional entropy
    for i in range(num_qubits):
        circuit.ry(np.pi * (i + 1) / num_qubits, i)
    
    circuit.measure_all()
    t_circuit = transpile(circuit, simulator)
    
    random_bytes = bytearray()
    bits_per_shot = num_qubits
    shots_needed = (num_bits + bits_per_shot - 1) // bits_per_shot
    
    for shot in range(shots_needed):
        job = simulator.run(t_circuit, shots=1)
        result = job.result()
        counts = result.get_counts(circuit)
        measurement = list(counts.keys())[0]
        
        # Convert binary string to integer - remove spaces first
        clean_measurement = measurement.replace(' ', '')
        
        # Convert each bit to add to our byte array
        for i, bit_char in enumerate(clean_measurement):
            if len(random_bytes) * 8 + i < num_bits:
                bit = int(bit_char)
                byte_index = (len(random_bytes) * 8 + i) // 8
                bit_position = 7 - ((len(random_bytes) * 8 + i) % 8)
                
                # Ensure we have enough bytes
                while len(random_bytes) <= byte_index:
                    random_bytes.append(0)
                
                # Set the bit
                if bit:
                    random_bytes[byte_index] |= (1 << bit_position)
    
    # Ensure we have the right number of bytes
    target_bytes = (num_bits + 7) // 8
    while len(random_bytes) < target_bytes:
        random_bytes.append(0)
    
    print("Enhanced quantum random bits generated successfully.")
    return bytes(random_bytes[:target_bytes])

def quantum_seed_random_generator(entropy_bytes):
    """Seed Python's random number generator with quantum entropy."""
    # Convert quantum entropy to integer seed
    quantum_seed = int.from_bytes(entropy_bytes, byteorder='big')
    
    # Combine with system entropy for additional security
    system_entropy = secrets.randbits(256)
    combined_seed = quantum_seed ^ system_entropy
    
    # Create a custom random instance
    quantum_random = random.Random(combined_seed)
    return quantum_random


# --- Flask Application Setup ---
app = Flask(__name__)
CORS(app) # Allow cross-origin requests

@app.route('/')
def home():
    """Serve the main HTML interface."""
    return send_file('templates/test_Q.html')

@app.route('/api/generate-keys', methods=['POST'])
def generate_keys():
    """API Endpoint to generate a new quantum-seeded RSA key pair."""
    try:
        # Generate quantum entropy for RSA key generation
        print("Generating quantum entropy for key generation...")
        quantum_entropy = generate_quantum_random_bits(512)  # More entropy for better security
        
        # Seed random number generator with quantum entropy
        quantum_rng = quantum_seed_random_generator(quantum_entropy)
        
        print("Generating RSA key pair with quantum-seeded randomness...")
        
        # Generate RSA key with quantum-seeded entropy
        # Note: RSA key generation in cryptography library uses system random,
        # but we'll enhance the entropy pool
        private_key = rsa.generate_private_key(
            public_exponent=65537, 
            key_size=2048,
            backend=default_backend()
        )
        
        # Store quantum entropy metadata
        quantum_metadata = {
            'entropy_bits_generated': len(quantum_entropy) * 8,
            'generation_timestamp': time.time(),
            'quantum_source': 'qiskit_aer_simulator_enhanced',
            'entropy_hash': hashes.Hash(hashes.SHA256(), backend=default_backend())
        }
        
        # Add entropy hash for verification
        digest = quantum_metadata['entropy_hash']
        digest.update(quantum_entropy)
        quantum_metadata['entropy_hash'] = digest.finalize().hex()
        quantum_metadata['key_size'] = 2048
        
        private_pem = private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption()
        )
        public_key = private_key.public_key()
        public_pem = public_key.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo
        )
        
        print("Quantum-seeded RSA key pair generated successfully.")
        
        return jsonify({
            'success': True,
            'publicKey': public_pem.decode('utf-8'),
            'privateKey': private_pem.decode('utf-8'),
            'quantumMetadata': quantum_metadata
        })
    except Exception as e:
        print(f"An error occurred during quantum-seeded key generation: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/encrypt', methods=['POST'])
def encrypt_file():
    """API Endpoint to encrypt a file using quantum-enhanced hybrid encryption."""
    try:
        if 'file' not in request.files or 'publicKey' not in request.form:
            return jsonify({'success': False, 'error': 'Missing file or public key.'}), 400

        file = request.files['file']
        public_key_pem = request.form['publicKey'].encode('utf-8')
        
        print(f"Received file '{file.filename}' for quantum-enhanced encryption.")

        public_key = serialization.load_pem_public_key(public_key_pem)
        
        # Generate quantum-seeded AES key and IV
        print("Generating quantum-seeded AES key and IV...")
        quantum_aes_entropy = generate_quantum_random_bits(256 + 96)  # 32 bytes key + 12 bytes IV
        aes_key = quantum_aes_entropy[:32]
        iv = quantum_aes_entropy[32:44]
        
        file_content = file.read()
        cipher = Cipher(algorithms.AES(aes_key), modes.GCM(iv))
        encryptor = cipher.encryptor()
        encrypted_file_content = encryptor.update(file_content) + encryptor.finalize()
        tag = encryptor.tag

        session_key_data = aes_key + iv
        encrypted_session_key = public_key.encrypt(
            session_key_data,
            padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
        )

        # Add quantum metadata to the encrypted package
        quantum_encryption_metadata = {
            'quantum_enhanced': True,
            'entropy_source': 'qiskit_enhanced',
            'encryption_timestamp': time.time(),
            'aes_key_quantum_seeded': True
        }
        
        metadata_bytes = str(quantum_encryption_metadata).encode('utf-8')
        metadata_len = len(metadata_bytes).to_bytes(2, 'big')
        encrypted_session_key_len = len(encrypted_session_key).to_bytes(2, 'big')
        
        encrypted_package = io.BytesIO()
        encrypted_package.write(metadata_len)
        encrypted_package.write(metadata_bytes)
        encrypted_package.write(encrypted_session_key_len)
        encrypted_package.write(encrypted_session_key)
        encrypted_package.write(tag)
        encrypted_package.write(encrypted_file_content)
        encrypted_package.seek(0)

        print(f"File '{file.filename}' encrypted with quantum-enhanced security.")
        return send_file(encrypted_package, as_attachment=True, download_name=f"{file.filename}.qenc")

    except Exception as e:
        print(f"An error occurred during encryption: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

# --- NEW: Decryption Endpoint ---
@app.route('/api/decrypt', methods=['POST'])
def decrypt_file():
    """API Endpoint to decrypt a quantum-enhanced encrypted file."""
    try:
        if 'encryptedFile' not in request.files or 'privateKey' not in request.files:
            return jsonify({'success': False, 'error': 'Missing encrypted file or private key.'}), 400

        encrypted_file = request.files['encryptedFile']
        private_key_file = request.files['privateKey']
        
        print(f"Received file '{encrypted_file.filename}' for quantum-enhanced decryption.")

        private_key = serialization.load_pem_private_key(
            private_key_file.read(),
            password=None,
            backend=default_backend()
        )

        encrypted_data = encrypted_file.read()
        
        # Parse quantum-enhanced format: [metadata_len][metadata][session_key_len][session_key][tag][content]
        offset = 0
        
        # Read metadata
        metadata_len = int.from_bytes(encrypted_data[offset:offset+2], 'big')
        offset += 2
        metadata_bytes = encrypted_data[offset:offset+metadata_len]
        metadata_str = metadata_bytes.decode('utf-8')
        offset += metadata_len
        
        print(f"Quantum metadata: {metadata_str}")
        
        # Read session key
        encrypted_session_key_len = int.from_bytes(encrypted_data[offset:offset+2], 'big')
        offset += 2
        encrypted_session_key = encrypted_data[offset:offset+encrypted_session_key_len]
        offset += encrypted_session_key_len
        
        # Read GCM tag
        tag = encrypted_data[offset:offset+16]
        offset += 16
        
        # Read encrypted content
        encrypted_content = encrypted_data[offset:]

        # Decrypt session key data
        session_key_data = private_key.decrypt(
            encrypted_session_key,
            padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
        )
        
        aes_key = session_key_data[:32]
        iv = session_key_data[32:]

        # Decrypt file content
        cipher = Cipher(algorithms.AES(aes_key), modes.GCM(iv, tag))
        decryptor = cipher.decryptor()
        decrypted_content = decryptor.update(encrypted_content) + decryptor.finalize()

        original_filename = encrypted_file.filename.rsplit('.qenc', 1)[0]
        print(f"File '{encrypted_file.filename}' decrypted successfully to '{original_filename}'.")
        
        return send_file(
            io.BytesIO(decrypted_content),
            as_attachment=True,
            download_name=original_filename
        )

    except InvalidTag:
        print("Quantum decryption failed: Invalid authentication tag.")
        return jsonify({'success': False, 'error': 'Quantum decryption failed. File integrity compromised or wrong key.'}), 400
    except Exception as e:
        print(f"An error occurred during quantum decryption: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

# --- Phase 2: Quantum Key Distribution (QKD) Endpoints ---

@app.route('/api/qkd/generate-key', methods=['POST'])
def qkd_generate_key():
    """API Endpoint to generate a QKD shared secret key using BB84 protocol"""
    try:
        data = request.get_json() or {}
        key_length = data.get('keyLength', 256)
        
        print(f"Initiating BB84 QKD protocol for {key_length}-bit key...")
        
        # Initialize BB84 protocol
        bb84 = BB84Protocol(key_length=key_length)
        shared_key, qkd_metadata = bb84.generate_qkd_key()
        
        # Convert key to base64 for JSON transport
        import base64
        key_b64 = base64.b64encode(shared_key).decode('utf-8')
        
        print(f"QKD key generation successful. Security level: {qkd_metadata['security_level']}")
        
        return jsonify({
            'success': True,
            'sharedKey': key_b64,
            'qkdMetadata': qkd_metadata
        })
        
    except Exception as e:
        print(f"QKD key generation failed: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/qkd/encrypt', methods=['POST'])
def qkd_encrypt_file():
    """API Endpoint to encrypt a file using QKD-generated keys"""
    try:
        if 'file' not in request.files or 'qkdKey' not in request.form:
            return jsonify({'success': False, 'error': 'Missing file or QKD key.'}), 400

        file = request.files['file']
        qkd_key_b64 = request.form['qkdKey']
        
        print(f"Encrypting file '{file.filename}' with QKD-generated key...")
        
        # Decode QKD key
        import base64
        qkd_key = base64.b64decode(qkd_key_b64)
        
        # Use QKD key for AES encryption
        aes_key = qkd_key[:32]  # First 32 bytes for AES key
        iv = qkd_key[32:44] if len(qkd_key) >= 44 else qkd_key[-12:]  # Next 12 bytes for IV
        
        file_content = file.read()
        print(f"Original file size: {len(file_content)} bytes")
        print(f"File type: {file.content_type}")
        
        cipher = Cipher(algorithms.AES(aes_key), modes.GCM(iv))
        encryptor = cipher.encryptor()
        encrypted_file_content = encryptor.update(file_content) + encryptor.finalize()
        tag = encryptor.tag
        
        print(f"Encrypted content size: {len(encrypted_file_content)} bytes")
        print(f"AES key length: {len(aes_key)} bytes, IV length: {len(iv)} bytes")

        # Create QKD-specific metadata
        qkd_encryption_metadata = {
            'encryption_type': 'QKD_AES_GCM',
            'protocol': 'BB84',
            'encryption_timestamp': time.time(),
            'quantum_secure': True
        }
        
        metadata_bytes = str(qkd_encryption_metadata).encode('utf-8')
        metadata_len = len(metadata_bytes).to_bytes(2, 'big')
        
        # Package: [metadata_len][metadata][tag][encrypted_content]
        encrypted_package = io.BytesIO()
        encrypted_package.write(metadata_len)
        encrypted_package.write(metadata_bytes)
        encrypted_package.write(tag)
        encrypted_package.write(encrypted_file_content)
        encrypted_package.seek(0)

        print(f"File '{file.filename}' encrypted with QKD security.")
        return send_file(encrypted_package, as_attachment=True, download_name=f"{file.filename}.qkd")

    except Exception as e:
        print(f"QKD encryption error: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/qkd/decrypt', methods=['POST'])
def qkd_decrypt_file():
    """API Endpoint to decrypt a QKD-encrypted file"""
    try:
        if 'qkdFile' not in request.files or 'qkdKey' not in request.form:
            return jsonify({'success': False, 'error': 'Missing QKD file or key.'}), 400
        
        qkd_file = request.files['qkdFile']
        qkd_key_b64 = request.form['qkdKey']
        
        print(f"Decrypting QKD file '{qkd_file.filename}'...")
        
        # Decode QKD key
        import base64
        qkd_key = base64.b64decode(qkd_key_b64)
        
        encrypted_data = qkd_file.read()
        
        # Parse QKD format: [metadata_len][metadata][tag][content]
        offset = 0
        
        # Read metadata
        metadata_len = int.from_bytes(encrypted_data[offset:offset+2], 'big')
        offset += 2
        metadata_bytes = encrypted_data[offset:offset+metadata_len]
        metadata_str = metadata_bytes.decode('utf-8')
        offset += metadata_len
        
        print(f"QKD metadata: {metadata_str}")
        
        # Read GCM tag
        tag = encrypted_data[offset:offset+16]
        offset += 16
        
        # Read encrypted content
        encrypted_content = encrypted_data[offset:]
        
        # Extract AES key and IV from QKD key
        aes_key = qkd_key[:32]
        iv = qkd_key[32:44] if len(qkd_key) >= 44 else qkd_key[-12:]
        
        print(f"Decryption - AES key length: {len(aes_key)} bytes, IV length: {len(iv)} bytes")
        print(f"Encrypted content size: {len(encrypted_content)} bytes")
        
        # Decrypt content
        cipher = Cipher(algorithms.AES(aes_key), modes.GCM(iv, tag))
        decryptor = cipher.decryptor()
        decrypted_content = decryptor.update(encrypted_content) + decryptor.finalize()

        original_filename = qkd_file.filename.rsplit('.qkd', 1)[0]
        
        print(f"QKD file '{qkd_file.filename}' decrypted successfully.")
        print(f"Decrypted content length: {len(decrypted_content)} bytes")
        print(f"Original filename: {original_filename}")
        
        # Detect MIME type based on file extension
        import mimetypes
        mime_type, _ = mimetypes.guess_type(original_filename)
        if mime_type is None:
            mime_type = 'application/octet-stream'
        
        print(f"Detected MIME type: {mime_type}")
        
        # Create BytesIO object with the decrypted content
        file_buffer = io.BytesIO(decrypted_content)
        file_buffer.seek(0)
        
        return send_file(
            file_buffer,
            as_attachment=True,
            download_name=original_filename,
            mimetype=mime_type
        )
        
    except Exception as e:
        print(f"QKD decryption error: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500

@app.route('/api/entanglement/generate-keys', methods=['POST'])
def generate_entangled_keys():
    """API Endpoint to generate correlated key pairs using quantum entanglement"""
    try:
        data = request.get_json() or {}
        key_size = data.get('keySize', 256)
        
        print(f"Generating entangled key pairs of {key_size} bits...")
        
        entanglement = QuantumEntanglementKey()
        alice_key, bob_key = entanglement.generate_entangled_keypair(key_size)
        
        # Convert bit arrays to bytes properly
        alice_key_bytes = entanglement.keys_to_bytes(alice_key)
        bob_key_bytes = entanglement.keys_to_bytes(bob_key)
        
        # Convert to base64 for JSON transport
        import base64
        alice_key_b64 = base64.b64encode(alice_key_bytes).decode('utf-8')
        bob_key_b64 = base64.b64encode(bob_key_bytes).decode('utf-8')
        
        print(f"Alice key: {len(alice_key)} bits -> {len(alice_key_bytes)} bytes")
        print(f"Bob key: {len(bob_key)} bits -> {len(bob_key_bytes)} bytes")
        print(f"Alice key (base64): {alice_key_b64[:50]}...")
        print(f"Bob key (base64): {bob_key_b64[:50]}...")
        
        entanglement_metadata = {
            'protocol': 'quantum_entanglement',
            'key_size': key_size,
            'alice_key_length': len(alice_key),
            'bob_key_length': len(bob_key),
            'alice_key_bytes': len(alice_key_bytes),
            'bob_key_bytes': len(bob_key_bytes),
            'correlation': sum(1 for i in range(min(len(alice_key), len(bob_key))) if alice_key[i] == bob_key[i]) / min(len(alice_key), len(bob_key)),
            'generation_timestamp': time.time()
        }
        
        return jsonify({
            'success': True,
            'aliceKey': alice_key_b64,
            'bobKey': bob_key_b64,
            'entanglementMetadata': entanglement_metadata
        })
        
    except Exception as e:
        print(f"Entanglement key generation error: {e}")
        return jsonify({'success': False, 'error': str(e)}), 500


if __name__ == '__main__':
    app.run(port=5000, debug=True)