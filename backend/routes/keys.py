# routes/keys.py
# Quantum key generation and management routes

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import db, User, QuantumKey
from utils.key_manager import (
    generate_quantum_seeded_rsa,
    generate_qkd_key,
    generate_entanglement_keys,
    bytes_to_hex
)
from pqc_hybrid import HybridPQCEncryption
from datetime import datetime, timedelta
import io
import base64

keys_bp = Blueprint('keys', __name__, url_prefix='/api/keys')


@keys_bp.route('/generate-rsa', methods=['POST'])
@jwt_required()
def generate_rsa():
    """Generate quantum-seeded RSA key pair"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        print(f"[Success] JWT verified! User ID: {current_user_id}")
        data = request.get_json() or {}
        key_size = data.get('keySize', 2048)
        
        print(f"User#{current_user_id} generating RSA-{key_size} key pair...")
        
        # Generate keys
        private_pem, public_pem, metadata = generate_quantum_seeded_rsa(key_size)
        
        # Generate a unique pair ID to link public and private keys
        import uuid
        pair_id = str(uuid.uuid4())[:8]
        
        # Store private key in database
        private_key_metadata = dict(metadata)
        private_key_metadata['pair_id'] = pair_id
        private_key_metadata['key_purpose'] = 'decryption'
        
        private_key = QuantumKey(
            user_id=current_user_id,
            key_type='rsa_private',
            key_name=f'RSA-{key_size} Private Key [{pair_id}]',
            key_data=private_pem
        )
        private_key.set_metadata(private_key_metadata)
        
        # Store public key in database with link to private key
        public_key_metadata = dict(metadata)
        public_key_metadata['pair_id'] = pair_id
        public_key_metadata['key_purpose'] = 'encryption'
        
        public_key = QuantumKey(
            user_id=current_user_id,
            key_type='rsa_public',
            key_name=f'RSA-{key_size} Public Key [{pair_id}]',
            key_data=public_pem
        )
        public_key.set_metadata(public_key_metadata)
        
        db.session.add(private_key)
        db.session.add(public_key)
        db.session.flush()  # Get IDs before commit
        
        # Update metadata with paired key IDs for easy lookup
        private_key_metadata['paired_public_key_id'] = public_key.id
        private_key.set_metadata(private_key_metadata)
        
        public_key_metadata['paired_private_key_id'] = private_key.id
        public_key.set_metadata(public_key_metadata)
        
        db.session.commit()
        
        print(f"RSA key pair stored for user#{current_user_id} (pair_id: {pair_id})")
        
        return jsonify({
            'success': True,
            'message': 'RSA key pair generated successfully',
            'privateKey': private_pem.decode('utf-8'),
            'publicKey': public_pem.decode('utf-8'),
            'quantumMetadata': metadata,
            'private_key_id': private_key.id,
            'public_key_id': public_key.id,
            'pair_id': pair_id
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"RSA generation error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/generate-qkd', methods=['POST'])
@jwt_required()
def generate_qkd():
    """Generate QKD shared key using BB84 protocol"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        data = request.get_json() or {}
        key_length = data.get('keyLength', 256)
        
        print(f"User#{current_user_id} generating QKD key ({key_length} bits)...")
        
        # Generate QKD key
        shared_key, metadata = generate_qkd_key(key_length)
        
        # Store key in database
        qkd_key = QuantumKey(
            user_id=current_user_id,
            key_type='qkd_shared',
            key_name=f'QKD-{key_length} Shared Key',
            key_data=shared_key.encode('utf-8')
        )
        qkd_key.set_metadata(metadata)
        
        # Set expiry (30 days)
        qkd_key.expires_at = datetime.utcnow() + timedelta(days=30)
        
        db.session.add(qkd_key)
        db.session.commit()
        
        print(f"QKD key stored for user#{current_user_id}")
        
        return jsonify({
            'success': True,
            'message': 'QKD key generated successfully',
            'sharedKey': shared_key,
            'metadata': metadata,
            'key_id': qkd_key.id
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"QKD generation error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/generate-entanglement', methods=['POST'])
@jwt_required()
def generate_entanglement():
    """Generate entangled key pair"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        data = request.get_json() or {}
        key_size = data.get('keySize', 256)
        
        print(f"User#{current_user_id} generating entangled key pair ({key_size} bits)...")
        
        # Generate entangled keys
        alice_key_bytes, bob_key_bytes, metadata = generate_entanglement_keys(key_size)
        
        # Store Alice's key
        alice_key = QuantumKey(
            user_id=current_user_id,
            key_type='entanglement_alice',
            key_name=f'Entanglement-{key_size} Alice Key',
            key_data=alice_key_bytes
        )
        alice_key.set_metadata(metadata)
        
        # Store Bob's key
        bob_key = QuantumKey(
            user_id=current_user_id,
            key_type='entanglement_bob',
            key_name=f'Entanglement-{key_size} Bob Key',
            key_data=bob_key_bytes
        )
        bob_key.set_metadata(metadata)
        
        db.session.add(alice_key)
        db.session.add(bob_key)
        db.session.commit()
        
        print(f"Entangled key pair stored for user#{current_user_id}")
        
        return jsonify({
            'success': True,
            'message': 'Entangled key pair generated successfully',
            'aliceKey': bytes_to_hex(alice_key_bytes),
            'bobKey': bytes_to_hex(bob_key_bytes),
            'entanglementMetadata': metadata,
            'alice_key_id': alice_key.id,
            'bob_key_id': bob_key.id
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"Entanglement generation error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/generate-pqc', methods=['POST'])
@jwt_required()
def generate_pqc():
    """Generate Post-Quantum Cryptography (Kyber-style) key pair"""
    try:
        current_user_id = int(get_jwt_identity())
        data = request.get_json() or {}
        
        print(f"User#{current_user_id} generating PQC key pair...")
        
        # Initialize PQC hybrid system
        pqc_system = HybridPQCEncryption()
        
        # Generate PQC keypair
        public_key, secret_key = pqc_system.generate_pqc_keypair()
        
        # Generate a unique pair ID to link public and secret keys
        import uuid
        pair_id = str(uuid.uuid4())[:8]
        
        # Encode keys to base64 for storage
        public_key_b64 = base64.b64encode(public_key).decode('utf-8')
        secret_key_b64 = base64.b64encode(secret_key).decode('utf-8')
        
        # Store public key
        public_pqc_key = QuantumKey(
            user_id=current_user_id,
            key_type='pqc_public',
            key_name=f'PQC-Kyber Public Key [{pair_id}]',
            key_data=public_key
        )
        
        # Store secret key
        secret_pqc_key = QuantumKey(
            user_id=current_user_id,
            key_type='pqc_secret',
            key_name=f'PQC-Kyber Secret Key [{pair_id}]',
            key_data=secret_key
        )
        
        db.session.add(public_pqc_key)
        db.session.add(secret_pqc_key)
        db.session.flush()  # Get IDs
        
        # Set metadata with pair linking
        public_pqc_key.set_metadata({
            'algorithm': 'Kyber-style KEM Simulation',
            'key_size_bytes': len(public_key),
            'security_level': 'Post-Quantum Secure (Lattice-based)',
            'scheme': 'Key Encapsulation Mechanism',
            'key_purpose': 'encryption',
            'pair_id': pair_id,
            'paired_secret_key_id': secret_pqc_key.id
        })
        
        secret_pqc_key.set_metadata({
            'algorithm': 'Kyber-style KEM Simulation',
            'key_size_bytes': len(secret_key),
            'security_level': 'Post-Quantum Secure (Lattice-based)',
            'scheme': 'Key Encapsulation Mechanism',
            'key_purpose': 'decryption',
            'pair_id': pair_id,
            'paired_public_key_id': public_pqc_key.id
        })
        
        db.session.add(public_pqc_key)
        db.session.add(secret_pqc_key)
        db.session.commit()
        
        print(f"PQC key pair stored for user#{current_user_id}")
        
        return jsonify({
            'success': True,
            'message': 'PQC key pair generated successfully',
            'publicKey': public_key_b64,
            'secretKey': secret_key_b64,
            'public_key_id': public_pqc_key.id,
            'secret_key_id': secret_pqc_key.id,
            'metadata': {
                'algorithm': 'Kyber-style KEM Simulation',
                'public_key_size': len(public_key),
                'secret_key_size': len(secret_key),
                'security_level': 'Post-Quantum Secure',
                'description': 'Lattice-based key encapsulation resistant to quantum attacks'
            }
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"PQC generation error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/my-keys', methods=['GET'])
@jwt_required()
def get_my_keys():
    """Get all quantum keys for current user (excluding file-sharing keys)"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        
        print(f"Get keys request - User ID: {current_user_id}")
        
        # Get all keys for user
        all_keys = QuantumKey.query.filter_by(user_id=current_user_id).order_by(QuantumKey.created_at.desc()).all()
        
        # Filter out file-sharing QKD keys (they are internal keys for encrypted file storage)
        # Only show user-generated keys (RSA, QKD-256, Entanglement, etc.)
        user_keys = [
            key for key in all_keys 
            if key.key_type != 'qkd_file_share'  # Exclude file-sharing keys
        ]
        
        print(f"Found {len(all_keys)} total keys, {len(user_keys)} user-generated keys for user {current_user_id}")
        if user_keys:
            print(f"First few user keys: {[(k.id, k.key_name, k.key_type) for k in user_keys[:3]]}")
        
        return jsonify({
            'keys': [key.to_dict() for key in user_keys],
            'count': len(user_keys)
        }), 200
        
    except Exception as e:
        print(f"Get keys error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/<int:key_id>/download', methods=['GET'])
@jwt_required()
def download_key(key_id):
    """Download a quantum key"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        
        key = QuantumKey.query.filter_by(id=key_id, user_id=current_user_id).first()
        
        if not key:
            return jsonify({'error': 'Key not found'}), 404
        
        # Create file-like object
        key_buffer = io.BytesIO(key.key_data)
        key_buffer.seek(0)
        
        # Determine filename extension
        ext_map = {
            'rsa_private': '.pem',
            'rsa_public': '.pem',
            'qkd_shared': '.qkd-key',
            'entanglement_alice': '.ent',
            'entanglement_bob': '.ent'
        }
        
        ext = ext_map.get(key.key_type, '.key')
        filename = f"{key.key_name.replace(' ', '_')}{ext}"
        
        return send_file(
            key_buffer,
            as_attachment=True,
            download_name=filename,
            mimetype='application/octet-stream'
        )
        
    except Exception as e:
        print(f"Download key error: {e}")
        return jsonify({'error': str(e)}), 500


@keys_bp.route('/<int:key_id>', methods=['DELETE'])
@jwt_required()
def delete_key(key_id):
    """Delete a quantum key"""
    try:
        current_user_id = int(get_jwt_identity())  # Convert string to int
        
        key = QuantumKey.query.filter_by(id=key_id, user_id=current_user_id).first()
        
        if not key:
            return jsonify({'error': 'Key not found'}), 404
        
        # Check if key is in use by any encrypted file
        from models import EncryptedFile
        files_using_key = EncryptedFile.query.filter(
            EncryptedFile.owner_id == current_user_id
        ).all()
        
        key_in_use = False
        files_referencing = []
        for ef in files_using_key:
            metadata = ef.get_metadata() or {}
            if metadata.get('key_id') == key_id or metadata.get('shared_key_id') == key_id:
                key_in_use = True
                files_referencing.append(ef.original_filename)
        
        if key_in_use:
            return jsonify({
                'error': f'Cannot delete key: it is used to encrypt {len(files_referencing)} file(s)',
                'files': files_referencing[:5]  # Show up to 5 filenames
            }), 409
        
        key_name = key.key_name
        
        db.session.delete(key)
        db.session.commit()
        
        print(f"User#{current_user_id} deleted key: {key_name}")
        
        return jsonify({
            'message': f'Key "{key_name}" deleted successfully'
        }), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"Delete key error: {e}")
        return jsonify({'error': str(e)}), 500
