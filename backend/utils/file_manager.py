# utils/file_manager.py
# File upload, storage, and retrieval utilities

import os
import hashlib
import secrets
import json
from werkzeug.utils import secure_filename
from Crypto.Cipher import AES, PKCS1_OAEP
from Crypto.PublicKey import RSA
from Crypto.Random import get_random_bytes
from Crypto.Util.Padding import pad, unpad
import base64
from config import Config
from models import db, QuantumKey, QKDSession
from quantum_protocols import BB84Protocol
from pqc_hybrid import HybridPQCEncryption
from datetime import datetime


def _normalize_key_bytes(key_data: bytes) -> bytes:
    """
    Normalize key data to raw bytes.
    - If key_data is base64-encoded (stored as UTF-8 string bytes), decode it.
    - If key_data is already raw bytes (e.g., PEM), return as-is.
    """
    if not key_data:
        raise ValueError("Key data is empty")

    # Check if it looks like a PEM key (RSA)
    if key_data.startswith(b'-----BEGIN'):
        return key_data  # Already raw PEM bytes

    # Try to decode as base64 (QKD/entanglement keys are stored this way)
    try:
        # First decode bytes to string, then base64 decode
        decoded = base64.b64decode(key_data)
        return decoded
    except Exception:
        # Not base64, return as-is (already raw bytes)
        return key_data


def generate_file_share_key(sender_id, recipient_id, file_id, variant='bb84', channel_noise=0.0):
    """
    Generate a QKD shared key for secure file sharing between two users
    Uses BB84 protocol to establish quantum-secure shared key
    
    Args:
        sender_id: ID of user sharing the file
        recipient_id: ID of user receiving the file
        file_id: ID of the file being shared
    
    Returns:
        tuple: (shared_key_id, qkd_metadata)
    """
    print(f"Generating QKD shared key for file sharing: sender={sender_id}, recipient={recipient_id}, file={file_id}")
    
    # Determine if decoy-state protocol should be used
    use_decoy = variant in ('bb84+decoy', 'decoy')
    
    # Run BB84 protocol with retry logic (quantum key generation can fail due to noise)
    max_retries = 3
    for attempt in range(max_retries):
        try:
            bb84 = BB84Protocol(key_length=256, channel_noise=channel_noise, use_decoy=use_decoy)
            shared_key_bytes, qkd_metadata = bb84.generate_qkd_key()
            break  # Success!
        except Exception as e:
            if attempt < max_retries - 1:
                print(f"[Warning] QKD attempt {attempt + 1} failed: {str(e)}. Retrying...")
                continue
            else:
                print(f"[Error] QKD failed after {max_retries} attempts")
                raise
    
    # Convert to base64 for storage
    shared_key_b64 = base64.b64encode(shared_key_bytes).decode('utf-8')
    
    # Create metadata
    key_name = f"File Share QKD: File#{file_id} (Sender→Recipient)"
    key_metadata = {
        'file_id': file_id,
        'sender_id': sender_id,
        'recipient_id': recipient_id,
        'qkd_protocol': qkd_metadata['protocol'],
        'key_length': qkd_metadata['key_length'],
        'error_rate': qkd_metadata['estimated_error_rate'],
        'security_level': qkd_metadata['security_level'],
        'sifting_rate': qkd_metadata['sifting_rate'],
        'generated_at': datetime.utcnow().isoformat(),
        'variant': variant,
        'channel_noise': channel_noise
    }
    
    # Store key for sender (for re-encryption)
    sender_key = QuantumKey(
        user_id=sender_id,
        key_type='qkd_file_share',
        key_name=f"{key_name} (Sender Copy)",
        key_data=shared_key_b64.encode('utf-8')
    )
    sender_key.set_metadata(key_metadata)
    
    # Store key for recipient (for decryption)
    recipient_key = QuantumKey(
        user_id=recipient_id,
        key_type='qkd_file_share',
        key_name=f"{key_name} (Recipient Copy)",
        key_data=shared_key_b64.encode('utf-8')
    )
    recipient_key.set_metadata(key_metadata)
    
    db.session.add(sender_key)
    db.session.add(recipient_key)
    db.session.flush()  # Get IDs without committing
    
    print(f"QKD key generated: sender_key_id={sender_key.id}, recipient_key_id={recipient_key.id}")
    print(f"Security: {qkd_metadata['security_level']}, Error rate: {qkd_metadata['estimated_error_rate']:.2%}")

    # Record telemetry for Lab view
    qkd_session = QKDSession(
        share_id=None,
        original_file_id=file_id,
        sender_id=sender_id,
        recipient_id=recipient_id,
        protocol=qkd_metadata.get('protocol', 'BB84'),
        variant=variant,
        security_level=qkd_metadata.get('security_level'),
        error_rate=qkd_metadata.get('estimated_error_rate'),
        sifting_rate=qkd_metadata.get('sifting_rate'),
        channel_noise=channel_noise
    )
    qkd_session.set_telemetry(qkd_metadata)
    db.session.add(qkd_session)
    db.session.flush()
    
    # Return the recipient's key ID (will be stored in FileShare.shared_key_id)
    return recipient_key.id, sender_key.id, qkd_metadata, qkd_session.id


def generate_storage_quantum_key(user_id, variant='bb84', channel_noise=0.0, key_length=256):
    """Derive a quantum key for at-rest storage provenance"""

    # Determine if decoy-state protocol should be used
    use_decoy = variant in ('bb84+decoy', 'decoy')

    max_retries = 3
    for attempt in range(max_retries):
        try:
            bb84 = BB84Protocol(key_length=key_length, channel_noise=channel_noise, use_decoy=use_decoy)
            shared_key_bytes, qkd_metadata = bb84.generate_qkd_key()
            break
        except Exception as error:
            if attempt < max_retries - 1:
                print(f"[Warning] Storage QKD attempt {attempt + 1} failed: {error}. Retrying...")
                continue
            print("[Error] Storage QKD generation failed")
            raise

    shared_key_b64 = base64.b64encode(shared_key_bytes).decode('utf-8')

    key_metadata = {
        'scope': 'storage',
        'owner_id': user_id,
        'qkd_protocol': qkd_metadata.get('protocol', 'BB84'),
        'key_length': qkd_metadata.get('key_length', key_length),
        'error_rate': qkd_metadata.get('estimated_error_rate'),
        'security_level': qkd_metadata.get('security_level'),
        'sifting_rate': qkd_metadata.get('sifting_rate'),
        'generated_at': datetime.utcnow().isoformat(),
        'variant': variant,
        'channel_noise': channel_noise
    }

    storage_key = QuantumKey(
        user_id=user_id,
        key_type='qkd_storage',
        key_name=f'Quantum Storage Key ({variant.upper()})',
        key_data=shared_key_b64.encode('utf-8')
    )
    storage_key.set_metadata(key_metadata)
    db.session.add(storage_key)
    db.session.flush()

    qkd_session = QKDSession(
        share_id=None,
        original_file_id=None,
        sender_id=user_id,
        recipient_id=user_id,
        protocol=qkd_metadata.get('protocol', 'BB84'),
        variant=variant,
        security_level=qkd_metadata.get('security_level'),
        error_rate=qkd_metadata.get('estimated_error_rate'),
        sifting_rate=qkd_metadata.get('sifting_rate'),
        channel_noise=channel_noise
    )
    telemetry_blob = dict(qkd_metadata)
    telemetry_blob['scope'] = 'storage'
    qkd_session.set_telemetry(telemetry_blob)
    db.session.add(qkd_session)
    db.session.flush()

    return storage_key.id, qkd_metadata, qkd_session.id


def encrypt_file(file_data, key, encryption_type):
    """
    Encrypt file data using specified encryption method
    
    Args:
        file_data: File bytes to encrypt
        key: QuantumKey object
        encryption_type: 'rsa', 'qkd', or 'entanglement'
    
    Returns:
        tuple: (encrypted_data, metadata_dict)
    """
    metadata = {
        'key_id': key.id,
        'encryption_type': encryption_type,
        'original_size': len(file_data)
    }
    
    if encryption_type == 'rsa':
        # RSA encryption (hybrid: RSA for key, AES-GCM for data)
        # Generate AES key and nonce for GCM
        aes_key = get_random_bytes(32)  # 256-bit AES key
        nonce = get_random_bytes(12)    # 96-bit nonce for GCM (recommended size)
        
        # Encrypt file data with AES-GCM (authenticated encryption)
        cipher_aes = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
        encrypted_data, auth_tag = cipher_aes.encrypt_and_digest(file_data)
        
        # Encrypt AES key with RSA public key
        # key_data is already bytes (LargeBinary field)
        rsa_key = RSA.import_key(key.key_data)
        cipher_rsa = PKCS1_OAEP.new(rsa_key)
        encrypted_aes_key = cipher_rsa.encrypt(aes_key)
        
        # Combine: [encrypted_aes_key_length(4 bytes)][encrypted_aes_key][nonce(12 bytes)][auth_tag(16 bytes)][encrypted_data]
        result = len(encrypted_aes_key).to_bytes(4, 'big') + encrypted_aes_key + nonce + auth_tag + encrypted_data
        
        metadata['nonce'] = base64.b64encode(nonce).decode()
        metadata['auth_tag'] = base64.b64encode(auth_tag).decode()
        metadata['cipher_mode'] = 'AES-256-GCM'
        
    elif encryption_type in ['qkd', 'entanglement']:
        # Symmetric encryption using quantum key with AES-GCM
        # Normalize key data (decode base64 if needed)
        quantum_key_data = _normalize_key_bytes(key.key_data)
        
        # Generate 256-bit key from quantum key using HKDF for proper key derivation
        from Crypto.Protocol.KDF import HKDF
        from Crypto.Hash import SHA256
        aes_key = HKDF(quantum_key_data, 32, salt=b'quantum-aes-key-v1', hashmod=SHA256, num_keys=1)
        nonce = get_random_bytes(12)  # 96-bit nonce for GCM
        
        # Encrypt with AES-GCM (authenticated encryption)
        cipher = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
        encrypted_data, auth_tag = cipher.encrypt_and_digest(file_data)
        
        # Combine: [nonce(12 bytes)][auth_tag(16 bytes)][encrypted_data]
        result = nonce + auth_tag + encrypted_data
        
        metadata['nonce'] = base64.b64encode(nonce).decode()
        metadata['auth_tag'] = base64.b64encode(auth_tag).decode()
        metadata['cipher_mode'] = 'AES-256-GCM'
    
    else:
        raise ValueError(f"Unsupported encryption type: {encryption_type}")
    
    return result, metadata


def decrypt_file(encrypted_data, key, encryption_type, metadata):
    """
    Decrypt file data using specified encryption method
    
    Args:
        encrypted_data: Encrypted file bytes
        key: QuantumKey object
        encryption_type: 'rsa', 'qkd', or 'entanglement'
        metadata: Metadata dictionary
    
    Returns:
        bytes: Decrypted file data
    """
    if encryption_type == 'rsa':
        # Extract components - detect cipher mode from metadata or data structure
        encrypted_key_length = int.from_bytes(encrypted_data[:4], 'big')
        encrypted_aes_key = encrypted_data[4:4+encrypted_key_length]
        
        # Check if this is GCM (newer) or CBC (legacy) format
        is_gcm = metadata.get('cipher_mode') == 'AES-256-GCM' or 'auth_tag' in metadata
        
        if is_gcm:
            # GCM format: [key_len(4)][encrypted_key][nonce(12)][auth_tag(16)][ciphertext]
            nonce = encrypted_data[4+encrypted_key_length:4+encrypted_key_length+12]
            auth_tag = encrypted_data[4+encrypted_key_length+12:4+encrypted_key_length+28]
            ciphertext = encrypted_data[4+encrypted_key_length+28:]
            
            # Decrypt AES key with RSA private key
            rsa_key = RSA.import_key(key.key_data)
            cipher_rsa = PKCS1_OAEP.new(rsa_key)
            aes_key = cipher_rsa.decrypt(encrypted_aes_key)
            
            # Decrypt and verify with AES-GCM
            cipher_aes = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
            decrypted_data = cipher_aes.decrypt_and_verify(ciphertext, auth_tag)
        else:
            # Legacy CBC format: [key_len(4)][encrypted_key][iv(16)][ciphertext]
            iv = encrypted_data[4+encrypted_key_length:4+encrypted_key_length+16]
            ciphertext = encrypted_data[4+encrypted_key_length+16:]
            
            rsa_key = RSA.import_key(key.key_data)
            cipher_rsa = PKCS1_OAEP.new(rsa_key)
            aes_key = cipher_rsa.decrypt(encrypted_aes_key)
            
            cipher_aes = AES.new(aes_key, AES.MODE_CBC, iv)
            decrypted_data = unpad(cipher_aes.decrypt(ciphertext), AES.block_size)
        
    elif encryption_type in ['qkd', 'entanglement']:
        # Check if this is GCM (newer) or CBC (legacy) format
        is_gcm = metadata.get('cipher_mode') == 'AES-256-GCM' or 'auth_tag' in metadata
        
        quantum_key_data = _normalize_key_bytes(key.key_data)
        
        if is_gcm:
            # GCM format: [nonce(12)][auth_tag(16)][ciphertext]
            nonce = encrypted_data[:12]
            auth_tag = encrypted_data[12:28]
            ciphertext = encrypted_data[28:]
            
            # Derive AES key using HKDF
            from Crypto.Protocol.KDF import HKDF
            from Crypto.Hash import SHA256
            aes_key = HKDF(quantum_key_data, 32, salt=b'quantum-aes-key-v1', hashmod=SHA256, num_keys=1)
            
            # Decrypt and verify with AES-GCM
            cipher = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
            decrypted_data = cipher.decrypt_and_verify(ciphertext, auth_tag)
        else:
            # Legacy CBC format: [iv(16)][ciphertext]
            iv = encrypted_data[:16]
            ciphertext = encrypted_data[16:]
            aes_key = hashlib.sha256(quantum_key_data).digest()
            cipher = AES.new(aes_key, AES.MODE_CBC, iv)
            decrypted_data = unpad(cipher.decrypt(ciphertext), AES.block_size)
    
    else:
        raise ValueError(f"Unsupported encryption type: {encryption_type}")
    
    return decrypted_data


def generate_secure_filename(original_filename):
    """Generate a secure unique filename"""
    # Get file extension
    ext = os.path.splitext(original_filename)[1].lower()
    
    # Generate random hash
    random_hash = secrets.token_hex(16)
    
    # Combine with timestamp for uniqueness
    import time
    timestamp = str(int(time.time()))
    
    return f"{random_hash}_{timestamp}{ext}"


def calculate_file_hash(file_data):
    """Calculate SHA-256 hash of file data"""
    return hashlib.sha256(file_data).hexdigest()


def save_encrypted_file(file_data, original_filename):
    """
    Save encrypted file to uploads directory
    
    Args:
        file_data: Encrypted file bytes
        original_filename: Original filename
    
    Returns:
        tuple: (encrypted_filename, file_hash, file_size)
    """
    # Generate secure filename
    encrypted_filename = generate_secure_filename(original_filename)
    
    # Calculate hash
    file_hash = calculate_file_hash(file_data)
    
    # Save file
    file_path = os.path.join(Config.UPLOAD_FOLDER, encrypted_filename)
    with open(file_path, 'wb') as f:
        f.write(file_data)
    
    file_size = len(file_data)
    
    print(f"Saved encrypted file: {encrypted_filename} ({file_size} bytes)")
    
    return encrypted_filename, file_hash, file_size


def read_encrypted_file(encrypted_filename):
    """
    Read encrypted file from uploads directory
    
    Args:
        encrypted_filename: Filename on disk
    
    Returns:
        bytes: Encrypted file data
    """
    file_path = os.path.join(Config.UPLOAD_FOLDER, encrypted_filename)
    
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {encrypted_filename}")
    
    with open(file_path, 'rb') as f:
        return f.read()


def delete_encrypted_file(encrypted_filename):
    """
    Securely delete encrypted file from uploads directory with shredding.
    
    Performs multi-pass overwrite before deletion to prevent data recovery.
    Uses DoD 5220.22-M inspired approach (3-pass minimum).
    
    Args:
        encrypted_filename: Filename on disk
    
    Returns:
        bool: True if deleted, False if not found
    """
    file_path = os.path.join(Config.UPLOAD_FOLDER, encrypted_filename)
    
    if os.path.exists(file_path):
        try:
            file_size = os.path.getsize(file_path)
            
            # Secure shredding: overwrite with random data multiple times
            with open(file_path, 'r+b') as f:
                # Pass 1: Overwrite with zeros
                f.seek(0)
                f.write(b'\x00' * file_size)
                f.flush()
                os.fsync(f.fileno())
                
                # Pass 2: Overwrite with ones
                f.seek(0)
                f.write(b'\xff' * file_size)
                f.flush()
                os.fsync(f.fileno())
                
                # Pass 3: Overwrite with cryptographically random data
                f.seek(0)
                from Crypto.Random import get_random_bytes
                # Write in chunks to handle large files
                chunk_size = 65536  # 64KB chunks
                bytes_written = 0
                while bytes_written < file_size:
                    chunk = min(chunk_size, file_size - bytes_written)
                    f.write(get_random_bytes(chunk))
                    bytes_written += chunk
                f.flush()
                os.fsync(f.fileno())
            
            # Now delete the file
            os.remove(file_path)
            print(f"Securely shredded and deleted file: {encrypted_filename}")
            return True
            
        except Exception as e:
            print(f"Warning: Secure deletion failed, falling back to normal delete: {e}")
            try:
                os.remove(file_path)
                return True
            except:
                return False
    
    return False


def allowed_file(filename):
    """Check if file extension is allowed"""
    if '.' not in filename:
        return False
    
    ext = filename.rsplit('.', 1)[1].lower()
    return ext in Config.ALLOWED_EXTENSIONS or True  # Allow all for now


def get_file_size_human(size_bytes):
    """Convert bytes to human readable format"""
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_bytes < 1024.0:
            return f"{size_bytes:.2f} {unit}"
        size_bytes /= 1024.0
    return f"{size_bytes:.2f} TB"


def encrypt_file_pqc_hybrid(file_data, rsa_key, qkd_key, pqc_public_key):
    """
    Encrypt file using triple-layer hybrid encryption: RSA + QKD + PQC
    
    Args:
        file_data: File bytes to encrypt
        rsa_key: QuantumKey object with RSA public key
        qkd_key: QuantumKey object with QKD shared key
        pqc_public_key: QuantumKey object with PQC public key
    
    Returns:
        tuple: (encrypted_data, metadata_dict)
    """
    # Initialize PQC hybrid system
    pqc_system = HybridPQCEncryption()
    
    # Extract keys
    rsa_pub_pem = rsa_key.key_data
    qkd_key_data = _normalize_key_bytes(qkd_key.key_data)
    pqc_pub_bytes = pqc_public_key.key_data
    
    # Encrypt file with hybrid scheme
    result = pqc_system.encrypt_file_hybrid(
        file_data=file_data,
        rsa_public_key=rsa_pub_pem,
        qkd_shared_key=qkd_key_data,
        kyber_public_key=pqc_pub_bytes
    )
    
    encrypted_data = result['encrypted_data']
    rsa_encrypted_key = result['rsa_encrypted_key']
    kyber_ct = result['kyber_ciphertext']
    mac = result['mac']
    iv = result['iv']
    
    metadata = {
        'encryption_type': 'pqc_hybrid',
        'rsa_key_id': rsa_key.id,
        'qkd_key_id': qkd_key.id,
        'pqc_key_id': pqc_public_key.id,
        'original_size': len(file_data),
        'encrypted_size': len(encrypted_data),
        'rsa_encrypted_key': base64.b64encode(rsa_encrypted_key).decode(),
        'kyber_ciphertext': base64.b64encode(kyber_ct).decode(),
        'mac': base64.b64encode(mac).decode(),
        'iv': base64.b64encode(iv).decode(),
        'scheme': 'RSA-OAEP + QKD + Kyber KEM',
        'security_level': 'Post-Quantum Secure'
    }
    
    return encrypted_data, metadata


def decrypt_file_pqc_hybrid(encrypted_data, rsa_key, qkd_key, pqc_secret_key, metadata):
    """
    Decrypt file using triple-layer hybrid decryption: RSA + QKD + PQC
    
    Args:
        encrypted_data: Encrypted file bytes
        rsa_key: QuantumKey object with RSA private key
        qkd_key: QuantumKey object with QKD shared key
        pqc_secret_key: QuantumKey object with PQC secret key
        metadata: Metadata dictionary with kyber_ciphertext and mac
    
    Returns:
        bytes: Decrypted file data
    """
    # Initialize PQC hybrid system
    pqc_system = HybridPQCEncryption()
    
    # Extract keys
    rsa_priv_pem = rsa_key.key_data
    qkd_key_data = _normalize_key_bytes(qkd_key.key_data)
    pqc_secret_bytes = pqc_secret_key.key_data
    
    # Decode all required data from metadata
    rsa_encrypted_key = base64.b64decode(metadata['rsa_encrypted_key'])
    kyber_ct = base64.b64decode(metadata['kyber_ciphertext'])
    expected_mac = base64.b64decode(metadata['mac'])
    iv = base64.b64decode(metadata['iv'])
    
    # Decrypt file with hybrid scheme
    decrypted_data = pqc_system.decrypt_file_hybrid(
        encrypted_data=encrypted_data,
        rsa_private_key=rsa_priv_pem,
        rsa_encrypted_key=rsa_encrypted_key,
        qkd_shared_key=qkd_key_data,
        kyber_secret_key=pqc_secret_bytes,
        kyber_ciphertext=kyber_ct,
        mac=expected_mac,
        iv=iv
    )
    
    return decrypted_data


def manual_decrypt_file(encrypted_data: bytes, key_data: bytes, encryption_hint: str = 'auto') -> tuple:
    """
    Manually decrypt an encrypted file using a provided raw key.
    This function does NOT require database access - it works purely with raw bytes.
    
    Supports:
    - AES-256-GCM (newer format) for QKD/symmetric encryption
    - AES-256-CBC (legacy format) for backward compatibility
    - RSA hybrid (RSA + AES) for asymmetric encryption
    
    Args:
        encrypted_data: Raw encrypted file bytes (from .enc file)
        key_data: Raw key bytes (AES key, QKD key, or RSA private key PEM)
        encryption_hint: 'auto', 'aes-gcm', 'aes-cbc', 'rsa', 'qkd'
    
    Returns:
        tuple: (decrypted_data, detection_info_dict)
        
    Raises:
        ValueError: If decryption fails or key is invalid
    """
    from Crypto.Protocol.KDF import HKDF
    from Crypto.Hash import SHA256
    
    detection_info = {
        'detected_format': None,
        'cipher_mode': None,
        'key_type': None,
        'success': False
    }
    
    # Detect key type
    is_rsa_key = key_data.startswith(b'-----BEGIN') and b'PRIVATE' in key_data
    is_pqc_key = key_data.startswith(b'KYBER-SK-V')
    
    try:
        if is_rsa_key:
            # RSA Hybrid decryption
            detection_info['key_type'] = 'RSA Private Key'
            decrypted = _manual_decrypt_rsa_hybrid(encrypted_data, key_data)
            detection_info['detected_format'] = 'RSA Hybrid'
            detection_info['success'] = True
            return decrypted, detection_info
            
        elif is_pqc_key:
            raise ValueError("PQC keys require all three keys (RSA, QKD, PQC). Use the full PQC decryption endpoint.")
        
        else:
            # Symmetric key (QKD/Entanglement/raw AES key)
            detection_info['key_type'] = 'Symmetric/QKD Key'
            
            # Try to decode if base64
            try:
                if len(key_data) > 44 and not any(b in key_data for b in [b'\x00', b'\xff']):
                    decoded_key = base64.b64decode(key_data)
                    if len(decoded_key) in [16, 24, 32, 64]:
                        key_data = decoded_key
            except:
                pass
            
            # Derive AES key using same method as encrypt_file
            aes_key = HKDF(key_data, 32, salt=b'quantum-aes-key-v1', hashmod=SHA256, num_keys=1)
            
            # Try GCM format first (newer): [nonce(12)][auth_tag(16)][ciphertext]
            if len(encrypted_data) > 28:
                try:
                    nonce = encrypted_data[:12]
                    auth_tag = encrypted_data[12:28]
                    ciphertext = encrypted_data[28:]
                    
                    cipher = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
                    decrypted = cipher.decrypt_and_verify(ciphertext, auth_tag)
                    
                    detection_info['detected_format'] = 'AES-256-GCM (Quantum)'
                    detection_info['cipher_mode'] = 'GCM'
                    detection_info['success'] = True
                    return decrypted, detection_info
                except Exception:
                    pass  # Try CBC format
            
            # Try CBC format (legacy): [iv(16)][ciphertext]
            if len(encrypted_data) > 16:
                try:
                    # Legacy CBC used SHA256 hash directly, not HKDF
                    aes_key_legacy = hashlib.sha256(key_data).digest()
                    iv = encrypted_data[:16]
                    ciphertext = encrypted_data[16:]
                    
                    cipher = AES.new(aes_key_legacy, AES.MODE_CBC, iv)
                    decrypted = unpad(cipher.decrypt(ciphertext), AES.block_size)
                    
                    detection_info['detected_format'] = 'AES-256-CBC (Legacy)'
                    detection_info['cipher_mode'] = 'CBC'
                    detection_info['success'] = True
                    return decrypted, detection_info
                except Exception:
                    pass
            
            raise ValueError("Failed to decrypt: Invalid key or unsupported encryption format")
            
    except ValueError:
        raise
    except Exception as e:
        raise ValueError(f"Decryption failed: {str(e)}")


def _manual_decrypt_rsa_hybrid(encrypted_data: bytes, rsa_private_pem: bytes) -> bytes:
    """
    Decrypt RSA hybrid encrypted file (RSA for key, AES for data)
    
    Format detection:
    - GCM: [key_len(4)][encrypted_aes_key][nonce(12)][auth_tag(16)][ciphertext]
    - CBC: [key_len(4)][encrypted_aes_key][iv(16)][ciphertext]
    """
    # Parse RSA key
    try:
        rsa_key = RSA.import_key(rsa_private_pem)
    except Exception as e:
        raise ValueError(f"Invalid RSA private key: {str(e)}")
    
    if not rsa_key.has_private():
        raise ValueError("RSA key must be a private key for decryption")
    
    # Extract encrypted AES key length and key
    if len(encrypted_data) < 4:
        raise ValueError("Encrypted data too short")
    
    encrypted_key_length = int.from_bytes(encrypted_data[:4], 'big')
    
    if encrypted_key_length > len(encrypted_data) - 4 or encrypted_key_length > 1024:
        raise ValueError("Invalid encrypted key length marker")
    
    encrypted_aes_key = encrypted_data[4:4+encrypted_key_length]
    remaining_data = encrypted_data[4+encrypted_key_length:]
    
    # Decrypt AES key with RSA
    try:
        cipher_rsa = PKCS1_OAEP.new(rsa_key)
        aes_key = cipher_rsa.decrypt(encrypted_aes_key)
    except Exception as e:
        raise ValueError(f"Failed to decrypt AES key with RSA: {str(e)}")
    
    # Try GCM format first: [nonce(12)][auth_tag(16)][ciphertext]
    if len(remaining_data) > 28:
        try:
            nonce = remaining_data[:12]
            auth_tag = remaining_data[12:28]
            ciphertext = remaining_data[28:]
            
            cipher_aes = AES.new(aes_key, AES.MODE_GCM, nonce=nonce)
            return cipher_aes.decrypt_and_verify(ciphertext, auth_tag)
        except Exception:
            pass  # Try CBC
    
    # Try CBC format: [iv(16)][ciphertext]
    if len(remaining_data) > 16:
        try:
            iv = remaining_data[:16]
            ciphertext = remaining_data[16:]
            
            cipher_aes = AES.new(aes_key, AES.MODE_CBC, iv)
            return unpad(cipher_aes.decrypt(ciphertext), AES.block_size)
        except Exception as e:
            raise ValueError(f"Failed to decrypt with AES: {str(e)}")
    
    raise ValueError("Encrypted data format not recognized")
