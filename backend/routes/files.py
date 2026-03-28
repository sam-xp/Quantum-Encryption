# routes/files.py
# File upload, encryption, and management endpoints

from flask import Blueprint, request, jsonify, send_file, current_app
from flask_jwt_extended import jwt_required, get_jwt_identity
from werkzeug.utils import secure_filename
import os
import hashlib
import secrets
import random
from datetime import datetime

from models import db, EncryptedFile, FileShare, User, QuantumKey, QKDSession, EntangledAccessSession
from utils.file_manager import (
    encrypt_file, decrypt_file, generate_storage_quantum_key,
    encrypt_file_pqc_hybrid, decrypt_file_pqc_hybrid
)
from utils.websocket_events import notify_file_shared, notify_files_updated, notify_file_downloaded

files_bp = Blueprint('files', __name__, url_prefix='/api/files')

def allowed_file(filename):
    """Check if file extension is allowed"""
    ALLOWED_EXTENSIONS = {'txt', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'doc', 'docx', 'zip', 'rar', 'json', 'csv'}
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@files_bp.route('/upload', methods=['POST'])
@jwt_required()
def upload_file():
    """Upload and encrypt a file"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        
        # Early file size check using Content-Length header (before reading into memory)
        content_length = request.content_length
        max_size = current_app.config['MAX_CONTENT_LENGTH']
        if content_length and content_length > max_size:
            return jsonify({'error': f'File too large. Maximum size is {max_size // (1024*1024)}MB'}), 413
        
        # Check if file is in request
        if 'file' not in request.files:
            return jsonify({'error': 'No file provided'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        if not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400
        
        # Get encryption parameters
        encryption_type = request.form.get('encryption_type', 'rsa')
        key_id = request.form.get('key_id')
        
        # PQC Hybrid parameters
        pqc_hybrid = str(request.form.get('pqc_hybrid', 'false')).lower() in {'true', '1', 'yes', 'on'}
        pqc_public_key_id = request.form.get('pqc_public_key_id')
        qkd_key_id = request.form.get('qkd_key_id')

        quantum_flag = str(request.form.get('quantum_provenance', 'false')).lower() in {'true', '1', 'yes', 'on'}
        quantum_variant_input = (request.form.get('quantum_variant') or 'bb84').lower()
        if quantum_variant_input not in {'bb84', 'bb84+decoy', 'bb84_decoy', 'decoy'}:
            quantum_variant_input = 'bb84'
        normalized_variant = 'bb84+decoy' if quantum_variant_input in {'bb84+decoy', 'bb84_decoy', 'decoy'} else 'bb84'
        try:
            channel_noise = float(request.form.get('quantum_channel_noise', 0.02))
        except (TypeError, ValueError):
            channel_noise = 0.02
        channel_noise = max(0.0, min(channel_noise, 0.15))

        quantum_provenance_payload = None
        storage_qkd_session_id = None

        if quantum_flag:
            print("[QKD] Quantum provenance requested for upload")
            storage_key_id, qkd_metadata, storage_qkd_session_id = generate_storage_quantum_key(
                user_id=user_id,
                variant=normalized_variant,
                channel_noise=channel_noise
            )
            key = QuantumKey.query.get(storage_key_id)
            encryption_type = 'qkd'
            quantum_provenance_payload = {
                'enabled': True,
                'variant': normalized_variant,
                'user_selection': quantum_variant_input,
                'protocol': qkd_metadata.get('protocol'),
                'security_level': qkd_metadata.get('security_level'),
                'error_rate': qkd_metadata.get('estimated_error_rate'),
                'sifting_rate': qkd_metadata.get('sifting_rate'),
                'channel_noise': channel_noise,
                'qkd_session_id': storage_qkd_session_id,
                'key_id': storage_key_id
            }
        else:
            if not key_id:
                return jsonify({'error': 'Encryption key ID is required'}), 400

            # Verify key belongs to user
            key = QuantumKey.query.filter_by(id=key_id, user_id=user_id).first()
            if not key:
                return jsonify({'error': 'Invalid key ID'}), 404
            
            # CRITICAL: Validate key type for encryption
            # RSA: Must use PUBLIC key for encryption (private key is for decryption only)
            # QKD/Entanglement: Symmetric keys are fine for both encrypt/decrypt
            # PQC: Handled separately above
            if key.key_type == 'rsa_private':
                return jsonify({
                    'error': 'Cannot encrypt with RSA private key',
                    'hint': 'Use the RSA PUBLIC key for encryption. Private keys are for decryption only.'
                }), 400
            
            if key.key_type == 'pqc_secret':
                return jsonify({
                    'error': 'Cannot encrypt with PQC secret key',
                    'hint': 'Use the PQC PUBLIC key for encryption. Secret keys are for decryption only.'
                }), 400
        
        # Handle PQC Hybrid encryption
        if pqc_hybrid:
            print("[PQC] Hybrid encryption requested")
            
            # Verify all required keys are provided
            if not key_id or not qkd_key_id or not pqc_public_key_id:
                return jsonify({
                    'error': 'PQC Hybrid encryption requires: RSA key, QKD key, and PQC public key'
                }), 400
            
            # Fetch all keys
            rsa_key = QuantumKey.query.filter_by(id=key_id, user_id=user_id, key_type='rsa_public').first()
            qkd_key = QuantumKey.query.filter_by(id=qkd_key_id, user_id=user_id).first()
            pqc_key = QuantumKey.query.filter_by(id=pqc_public_key_id, user_id=user_id, key_type='pqc_public').first()
            
            if not rsa_key or not qkd_key or not pqc_key:
                return jsonify({'error': 'One or more keys not found or invalid'}), 404
            
            key = rsa_key  # Primary key reference
        
        # Read file content
        file_content = file.read()
        file_size = len(file_content)
        
        # Check file size limit (100MB)
        if file_size > current_app.config['MAX_CONTENT_LENGTH']:
            return jsonify({'error': 'File too large'}), 413
        
        # Generate unique encrypted filename
        original_filename = secure_filename(file.filename)
        file_hash = hashlib.sha256(file_content).hexdigest()
        encrypted_filename = f"{hashlib.sha256(f'{user_id}_{original_filename}_{datetime.utcnow()}'.encode()).hexdigest()}.enc"
        
        # Encrypt the file
        if pqc_hybrid:
            print(f"Encrypting file with PQC Hybrid (RSA + QKD + Kyber)")
            encrypted_data, metadata = encrypt_file_pqc_hybrid(file_content, rsa_key, qkd_key, pqc_key)
        else:
            encrypted_data, metadata = encrypt_file(file_content, key, encryption_type)
        
        # Save encrypted file to disk
        upload_folder = current_app.config['UPLOAD_FOLDER']
        file_path = os.path.join(upload_folder, encrypted_filename)
        
        with open(file_path, 'wb') as f:
            f.write(encrypted_data)
        
        # Create database record
        encrypted_file = EncryptedFile(
            owner_id=user_id,
            original_filename=original_filename,
            encrypted_filename=encrypted_filename,
            encryption_type=encryption_type,
            file_size=file_size,
            file_hash=file_hash
        )

        if quantum_provenance_payload:
            metadata['quantum_provenance'] = quantum_provenance_payload

        encrypted_file.set_metadata(metadata)

        db.session.add(encrypted_file)
        db.session.flush()

        if storage_qkd_session_id:
            storage_session = QKDSession.query.get(storage_qkd_session_id)
            if storage_session:
                storage_session.original_file_id = encrypted_file.id

        db.session.commit()
        
        response_payload = {
            'message': 'File uploaded and encrypted successfully',
            'file': encrypted_file.to_dict()
        }

        if quantum_provenance_payload:
            response_payload['quantum_provenance'] = quantum_provenance_payload
            response_payload['qkd_session_id'] = storage_qkd_session_id

        return jsonify(response_payload), 201
        
    except Exception as e:
        db.session.rollback()
        current_app.logger.error(f"File upload error: {str(e)}")
        return jsonify({'error': 'Failed to upload file'}), 500


@files_bp.route('/my-files', methods=['GET'])
@jwt_required()
def get_my_files():
    """Get all files owned by the current user (excluding received shared files)"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        
        print(f"\n=== GET MY FILES REQUEST ===")
        print(f"User ID: {user_id}")
        
        # Get only original files uploaded by user (not shared copies received from others)
        # shared_copy_of=None means it's an original file, not a shared copy
        files = EncryptedFile.query.filter_by(
            owner_id=user_id,
            shared_copy_of=None  # Exclude shared copies
        ).order_by(EncryptedFile.created_at.desc()).all()
        
        print(f"Found {len(files)} original files for user {user_id}")
        for f in files:
            print(f"  - File ID: {f.id}, Name: {f.original_filename}, Owner: {f.owner_id}, SharedCopyOf: {f.shared_copy_of}")
        
        # Also show what would be returned WITHOUT the filter
        all_files = EncryptedFile.query.filter_by(owner_id=user_id).all()
        print(f"Total files owned by user (including shared copies): {len(all_files)}")
        for f in all_files:
            if f.shared_copy_of is not None:
                print(f"  - FILTERED OUT: File ID: {f.id}, Name: {f.original_filename}, SharedCopyOf: {f.shared_copy_of}")
        
        print("=== END GET MY FILES ===\n")
        
        return jsonify({
            'files': [f.to_dict() for f in files]
        }), 200
        
    except Exception as e:
        print(f"Get my files error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Get files error: {str(e)}")
        return jsonify({'error': 'Failed to fetch files'}), 500


@files_bp.route('/shared-files', methods=['GET'])
@jwt_required()
def get_shared_files():
    """Get all files shared with the current user"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        
        print(f"\n=== GET SHARED FILES REQUEST ===")
        print(f"User ID: {user_id}")
        
        # Get file shares where user is recipient - ORDER BY newest first
        shares = FileShare.query.filter(
            FileShare.recipient_id == user_id,
            FileShare.status.notin_(['deleted_by_recipient', 'revoked_by_owner'])
        ).order_by(FileShare.created_at.desc()).all()
        
        print(f"Found {len(shares)} FileShare records for recipient_id={user_id}")
        
        # Debug: print all shares in database
        all_shares = FileShare.query.all()
        print(f"\nAll FileShare records in database ({len(all_shares)}):")
        for s in all_shares:
            print(f"  - Share ID: {s.id}, file_id: {s.file_id}, sender: {s.sender_id}, recipient: {s.recipient_id}")
        
        shared_files = []
        for share in shares:
            print(f"\nProcessing share {share.id}:")
            print(f"  - file_id: {share.file_id}")
            print(f"  - sender_id: {share.sender_id}")
            print(f"  - recipient_id: {share.recipient_id}")
            
            try:
                file_data = share.file.to_dict()
                file_data['share_id'] = share.id
                file_data['sender'] = share.sender.username
                file_data['shared_at'] = share.created_at.isoformat()
                file_data['status'] = share.status

                if share.entangled_session:
                    file_data['entanglement'] = share.entangled_session.to_dict()

                telemetry = share.qkd_sessions.all()
                if telemetry:
                    file_data['telemetry'] = [session.to_dict(compact=True) for session in telemetry]
                shared_files.append(file_data)
                print(f"  - Added file: {file_data['original_filename']}")
            except Exception as file_error:
                print(f"  - ERROR processing share {share.id}: {str(file_error)}")
                import traceback
                traceback.print_exc()
        
        print(f"\nReturning {len(shared_files)} shared files")
        print("=== END GET SHARED FILES ===\n")
        
        return jsonify({
            'files': shared_files
        }), 200
        
    except Exception as e:
        print(f"Get shared files error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Get shared files error: {str(e)}")
        return jsonify({'error': 'Failed to fetch shared files'}), 500


@files_bp.route('/sent-files', methods=['GET'])
@jwt_required()
def get_sent_files():
    """Get all files sent by the current user"""
    try:
        user_id = int(get_jwt_identity())
        
        print(f"Get sent files - User ID: {user_id}")
        
        # Get file shares where user is sender - ORDER BY newest first
        shares = FileShare.query.filter(
            FileShare.sender_id == user_id,
            FileShare.status != 'revoked_by_owner'
        ).order_by(FileShare.created_at.desc()).all()
        
        print(f"Found {len(shares)} sent shares for user {user_id}")
        
        sent_files = []
        for share in shares:
            metadata = share.get_metadata() or {}
            if metadata.get('sender_deleted_at'):
                continue  # Sender chose to hide this share

            file_data = share.file.to_dict()
            file_data['share_id'] = share.id
            file_data['recipient'] = share.recipient.username
            file_data['shared_at'] = share.created_at.isoformat()
            file_data['status'] = share.status

            if share.entangled_session:
                file_data['entanglement'] = share.entangled_session.to_dict()

            telemetry = share.qkd_sessions.all()
            if telemetry:
                file_data['telemetry'] = [session.to_dict(compact=True) for session in telemetry]
            sent_files.append(file_data)
        
        print(f"Returning {len(sent_files)} sent files")
        
        return jsonify({
            'files': sent_files
        }), 200
        
    except Exception as e:
        print(f"Get sent files error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Get sent files error: {str(e)}")
        return jsonify({'error': 'Failed to fetch sent files'}), 500


@files_bp.route('/download/<int:file_id>', methods=['GET'])
@jwt_required()
def download_file(file_id):
    """Download and decrypt a file (supports both owned and shared files)"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        
        print(f"Download request - User ID: {user_id}, File ID: {file_id}")
        
        # Check if file belongs to user or is shared with user
        encrypted_file = EncryptedFile.query.get(file_id)
        if not encrypted_file:
            print(f"File {file_id} not found in database")
            return jsonify({'error': 'File not found'}), 404
        
        print(f"File owner_id: {encrypted_file.owner_id}")
        print(f"Is shared copy: {encrypted_file.shared_copy_of is not None}")
        
        # Check authorization
        is_owner = encrypted_file.owner_id == user_id
        
        # For shared files, check if user is the recipient
        # (the shared copy is owned by the recipient)
        if not is_owner:
            print(f"Access denied: User {user_id} trying to access file owned by {encrypted_file.owner_id}")
            return jsonify({'error': 'Unauthorized access'}), 403
        
        # For shared copies make sure share has not been revoked
        if encrypted_file.shared_copy_of and not is_owner:
            share = FileShare.query.filter_by(file_id=file_id, recipient_id=user_id).first()
            if share:
                if share.status == 'revoked_by_owner':
                    return jsonify({'error': 'Access to this encrypted file has been revoked by the sender'}), 403
                if share.status == 'deleted_by_recipient':
                    return jsonify({'error': 'This shared file was deleted from your workspace'}), 404

        # Read encrypted file from disk
        file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], encrypted_file.encrypted_filename)
        
        print(f"Looking for file at: {file_path}")
        
        if not os.path.exists(file_path):
            print(f"ERROR: File not found on disk: {encrypted_file.encrypted_filename}")
            return jsonify({'error': 'File not found on disk'}), 404
        
        with open(file_path, 'rb') as f:
            encrypted_data = f.read()
        
        print(f"Read {len(encrypted_data)} bytes")
        
        # Get decryption key
        metadata = encrypted_file.get_metadata()
        key_id = metadata.get('key_id')
        encryption_type = encrypted_file.encryption_type
        
        print(f"Original key ID from metadata: {key_id}, encryption type: {encryption_type}")
        
        # CRITICAL FIX: For RSA encryption, we encrypted with PUBLIC key
        # but we need the PRIVATE key for decryption
        # The key_id in metadata points to the PUBLIC key used for encryption
        # We need to find the corresponding PRIVATE key
        
        if encryption_type == 'rsa':
            # First, get the public key that was used for encryption
            public_key = QuantumKey.query.get(key_id)
            if not public_key:
                return jsonify({'error': 'Original encryption key not found'}), 404
            
            # Verify ownership
            if public_key.user_id != user_id:
                return jsonify({'error': 'Encryption key access denied'}), 403
            
            # Try to find paired private key from metadata
            public_key_metadata = public_key.get_metadata()
            paired_private_key_id = public_key_metadata.get('paired_private_key_id')
            
            if paired_private_key_id:
                # Use the explicitly paired private key
                key = QuantumKey.query.filter_by(
                    id=paired_private_key_id,
                    user_id=user_id,
                    key_type='rsa_private'
                ).first()
                if key:
                    print(f"Found paired RSA private key: {key.key_name} (id: {key.id})")
            else:
                key = None
            
            # Fallback: Find the matching private key by pair_id or creation time
            if not key:
                pair_id = public_key_metadata.get('pair_id')
                if pair_id:
                    # Find private key with same pair_id
                    key = QuantumKey.query.filter_by(
                        user_id=user_id,
                        key_type='rsa_private'
                    ).filter(
                        QuantumKey.key_name.contains(pair_id)
                    ).first()
                
                if not key:
                    # Last resort: Find any private key created around the same time
                    key = QuantumKey.query.filter_by(
                        user_id=user_id,
                        key_type='rsa_private'
                    ).filter(
                        QuantumKey.created_at <= public_key.created_at
                    ).order_by(QuantumKey.created_at.desc()).first()
            
            if not key:
                return jsonify({
                    'error': 'RSA private key not found',
                    'hint': 'The matching private key may have been deleted. Files encrypted with this public key cannot be decrypted.'
                }), 404
            
            print(f"Found RSA private key for decryption: {key.key_name} (id: {key.id})")
        else:
            # For QKD/Entanglement, the same symmetric key is used for both encrypt/decrypt
            key = QuantumKey.query.get(key_id)
            
            if not key:
                print(f"ERROR: Decryption key {key_id} not found")
                return jsonify({'error': 'Decryption key not found. The encryption key may have been deleted.'}), 404
            
            # Verify the key belongs to the current user
            if key.user_id != user_id:
                print(f"ERROR: Key {key_id} belongs to user {key.user_id}, not {user_id}")
                return jsonify({'error': 'Decryption key access denied'}), 403
        
        print(f"Found decryption key: {key.key_name} (type: {key.key_type})")
        print(f"Decrypting file using {encrypted_file.encryption_type} encryption...")
        
        # Decrypt file
        if metadata.get('encryption_type') == 'pqc_hybrid':
            print("Using PQC Hybrid decryption")
            
            # Get all required keys for PQC hybrid decryption
            rsa_key_id = metadata.get('rsa_key_id')
            qkd_key_id = metadata.get('qkd_key_id')
            pqc_key_id = metadata.get('pqc_key_id')
            
            # For shared files, adjust key IDs to point to recipient's keys
            # (The sharing process should have created recipient copies)
            
            rsa_key = QuantumKey.query.filter_by(id=rsa_key_id, user_id=user_id).first()
            qkd_key = QuantumKey.query.filter_by(id=qkd_key_id, user_id=user_id).first()
            
            # For PQC, we need the SECRET key for decryption (not public key)
            # Find the corresponding secret key
            pqc_secret_key = QuantumKey.query.filter_by(
                user_id=user_id,
                key_type='pqc_secret'
            ).order_by(QuantumKey.created_at.desc()).first()
            
            if not rsa_key or not qkd_key or not pqc_secret_key:
                missing = []
                if not rsa_key: missing.append('RSA')
                if not qkd_key: missing.append('QKD')
                if not pqc_secret_key: missing.append('PQC secret')
                return jsonify({
                    'error': f'Missing decryption keys: {", ".join(missing)}'
                }), 404
            
            print(f"Decrypting with RSA key {rsa_key.id}, QKD key {qkd_key.id}, PQC key {pqc_secret_key.id}")
            decrypted_data = decrypt_file_pqc_hybrid(encrypted_data, rsa_key, qkd_key, pqc_secret_key, metadata)
        else:
            # Standard decryption
            decrypted_data = decrypt_file(encrypted_data, key, encrypted_file.encryption_type, metadata)
        
        print(f"Decryption successful - {len(decrypted_data)} bytes")
        
        # If this is a shared file, update FileShare status
        if encrypted_file.shared_copy_of:
            file_share = FileShare.query.filter_by(
                file_id=file_id,
                recipient_id=user_id
            ).first()

            if file_share:
                if file_share.status == 'revoked_by_owner':
                    print("Access attempt on revoked file share")
                    return jsonify({'error': 'Access to this file has been revoked by the sender'}), 403

                if file_share.status == 'deleted_by_recipient':
                    print("Access attempt on deleted shared copy")
                    return jsonify({'error': 'This shared file was deleted from your workspace'}), 404

                if file_share.status == 'entanglement_pending':
                    print("Access blocked: entangled handshake incomplete")
                    entangled_payload = file_share.entangled_session.to_dict() if file_share.entangled_session else None
                    return jsonify({
                        'error': 'Entangled access lock is still pending confirmation',
                        'entanglement': entangled_payload
                    }), 423

                if file_share.status == 'pending':
                    file_share.status = 'downloaded'
                    db.session.commit()
                    print(f"Updated FileShare status to 'downloaded'")

                    # Notify sender that recipient downloaded the file
                    try:
                        sender_id = file_share.sender_id
                        recipient = User.query.get(user_id)
                        recipient_name = recipient.username if recipient else f'User#{user_id}'
                        notify_file_downloaded(sender_id, recipient_name, encrypted_file.original_filename)
                        notify_files_updated(sender_id, 'downloaded', file_id, encrypted_file.original_filename, {'recipient': recipient_name})
                        notify_files_updated(user_id, 'downloaded', file_id, encrypted_file.original_filename)
                    except Exception as notify_err:
                        print(f"[Warning] Download notification failed: {notify_err}")
        
        # Save to temporary file and send
        temp_path = os.path.join(current_app.config['UPLOAD_FOLDER'], f'temp_{encrypted_file.original_filename}')
        with open(temp_path, 'wb') as f:
            f.write(decrypted_data)
        
        # Send file and then delete temp file
        response = send_file(
            temp_path,
            as_attachment=True,
            download_name=encrypted_file.original_filename
        )
        
        # Clean up temp file after sending
        @response.call_on_close
        def cleanup():
            try:
                os.remove(temp_path)
                print(f"Cleaned up temporary file: {temp_path}")
            except:
                pass
        
        print(f"Download complete for {encrypted_file.original_filename}")
        return response
        
    except Exception as e:
        print(f"Download file error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Download file error: {str(e)}")
        return jsonify({'error': 'Failed to download file'}), 500


@files_bp.route('/download-encrypted/<int:file_id>', methods=['GET'])
@jwt_required()
def download_encrypted_file(file_id):
    """Download encrypted file without decryption (for backup/transfer)"""
    try:
        user_id = int(get_jwt_identity())
        
        # Check if file belongs to user or is shared with user
        encrypted_file = EncryptedFile.query.get(file_id)
        if not encrypted_file:
            return jsonify({'error': 'File not found'}), 404
        
        is_owner = encrypted_file.owner_id == user_id
        is_shared = FileShare.query.filter_by(file_id=file_id, recipient_id=user_id).first() is not None
        
        if not (is_owner or is_shared):
            return jsonify({'error': 'Unauthorized access'}), 403
        
        # Read encrypted file from disk
        file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], encrypted_file.encrypted_filename)
        
        if not os.path.exists(file_path):
            return jsonify({'error': 'File not found on disk'}), 404
        
        # Send encrypted file as-is
        # Use original filename with .enc extension
        download_name = f"{encrypted_file.original_filename}.enc"
        
        return send_file(
            file_path,
            as_attachment=True,
            download_name=download_name,
            mimetype='application/octet-stream'
        )
        
    except Exception as e:
        current_app.logger.error(f"Download encrypted file error: {str(e)}")
        return jsonify({'error': 'Failed to download encrypted file'}), 500


@files_bp.route('/share', methods=['POST'])
@jwt_required()
def share_file():
    """Share a file with another user using BB84 QKD"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        data = request.get_json() or {}
        
        file_id = data.get('file_id')
        recipient_username = data.get('recipient_username')
        
        print(f"Share request - Sender ID: {user_id}, Recipient: {recipient_username}, File ID: {file_id}")
        
        if not file_id or not recipient_username:
            return jsonify({'error': 'File ID and recipient username are required'}), 400
        
        # Verify file belongs to user
        encrypted_file = EncryptedFile.query.filter_by(id=file_id, owner_id=user_id).first()
        if not encrypted_file:
            return jsonify({'error': 'File not found or unauthorized'}), 404
        
        # Find recipient user
        recipient = User.query.filter_by(username=recipient_username).first()
        if not recipient:
            print(f"Recipient '{recipient_username}' not found in database")
            return jsonify({'error': 'Recipient user not found'}), 404
        
        print(f"Recipient found - ID: {recipient.id}, Username: {recipient.username}")
        
        if recipient.id == user_id:
            print(f"ERROR: User {user_id} trying to share with themselves!")
            return jsonify({'error': 'Cannot share file with yourself'}), 400

        quantum_options = data.get('quantum_options') or {}
        qkd_variant = (quantum_options.get('qkd_variant') or 'bb84').lower()
        if qkd_variant not in {'bb84', 'bb84+decoy', 'bb84_decoy', 'decoy'}:
            qkd_variant = 'bb84'

        channel_noise = quantum_options.get('channel_noise', 0.0)
        try:
            channel_noise = float(channel_noise)
        except (TypeError, ValueError):
            channel_noise = 0.0
        channel_noise = max(0.0, min(channel_noise, 0.15))

        entangled_required = bool(quantum_options.get('entangled_access'))
        
        # Check if already shared
        existing_share = FileShare.query.filter_by(
            file_id=file_id,
            sender_id=user_id,
            recipient_id=recipient.id
        ).first()
        
        if existing_share:
            return jsonify({'error': 'File already shared with this user'}), 400
        
        print("=== QUANTUM FILE SHARING PROTOCOL ===")
        print(f"Step 1: Establishing quantum channel between User {user_id} and User {recipient.id}")
        
        # Step 1: Generate BB84 QKD shared key
        from utils.file_manager import generate_file_share_key
        recipient_key_id, sender_key_id, qkd_metadata, qkd_session_id = generate_file_share_key(
            sender_id=user_id,
            recipient_id=recipient.id,
            file_id=file_id,
            variant='bb84+decoy' if qkd_variant in {'bb84+decoy', 'bb84_decoy', 'decoy'} else 'bb84',
            channel_noise=channel_noise
        )
        
        if qkd_variant in {'bb84+decoy', 'bb84_decoy', 'decoy'}:
            qkd_metadata['protocol'] = 'BB84 + Decoy'
            qkd_metadata['decoy_states'] = True

        qkd_metadata['variant'] = qkd_variant
        qkd_metadata['channel_noise'] = channel_noise

        print(f"Step 2: QKD key established - Security: {qkd_metadata['security_level']}")
        
        # Step 2: Decrypt original file using sender's key
        file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], encrypted_file.encrypted_filename)
        
        if not os.path.exists(file_path):
            return jsonify({'error': 'File not found on disk'}), 404
        
        with open(file_path, 'rb') as f:
            encrypted_data = f.read()
        
        # Get sender's original encryption key
        original_metadata = encrypted_file.get_metadata()
        sender_key = QuantumKey.query.get(original_metadata.get('key_id'))
        if not sender_key:
            return jsonify({'error': 'Original encryption key not found'}), 500
        
        print(f"Step 3: Decrypting original file with sender's key {sender_key.id}")
        
        from utils.file_manager import decrypt_file
        decrypted_data = decrypt_file(
            encrypted_data,
            sender_key,
            encrypted_file.encryption_type,
            original_metadata
        )
        
        print(f"Step 4: Re-encrypting with QKD shared key (recipient key ID: {recipient_key_id})")
        
        # Step 3: Re-encrypt file with QKD shared key
        recipient_shared_key = QuantumKey.query.get(recipient_key_id)
        
        from utils.file_manager import encrypt_file
        re_encrypted_data, re_encryption_metadata = encrypt_file(
            decrypted_data,
            recipient_shared_key,
            'qkd'  # Use QKD symmetric encryption
        )
        
        # Step 4: Store re-encrypted file as separate copy
        # Generate unique filename for shared copy
        shared_filename = f"{secrets.token_hex(32)}.enc"
        shared_file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], shared_filename)
        
        with open(shared_file_path, 'wb') as f:
            f.write(re_encrypted_data)
        
        print(f"Step 5: Storing shared copy as {shared_filename}")
        
        # Create new EncryptedFile record for shared copy
        shared_file = EncryptedFile(
            owner_id=recipient.id,  # Recipient owns the shared copy
            original_filename=encrypted_file.original_filename,
            encrypted_filename=shared_filename,
            encryption_type='qkd',
            file_size=len(re_encrypted_data),
            file_hash=hashlib.sha256(decrypted_data).hexdigest(),
            shared_copy_of=file_id  # Link to original file
        )
        
        # Store encryption metadata with shared key reference
        re_encryption_metadata['key_id'] = recipient_key_id
        re_encryption_metadata['shared_key_id'] = recipient_key_id
        re_encryption_metadata['sender_id'] = user_id
        re_encryption_metadata['original_file_id'] = file_id
        shared_file.set_metadata(re_encryption_metadata)
        
        db.session.add(shared_file)
        db.session.flush()  # Get shared_file.id
        
        print(f"Step 6: Creating FileShare record")
        
        # Create file share record
        file_share = FileShare(
            file_id=shared_file.id,  # Point to the shared copy
            sender_id=user_id,
            recipient_id=recipient.id,
            shared_key_id=recipient_key_id  # Store QKD shared key ID
        )
        
        # Build quantum metadata to persist on share
        share_metadata = {
            'original_file_id': file_id,
            'qkd_protocol': qkd_metadata['protocol'],
            'qkd_variant': qkd_variant,
            'error_rate': qkd_metadata['estimated_error_rate'],
            'security_level': qkd_metadata['security_level'],
            'sifting_rate': qkd_metadata['sifting_rate'],
            'channel_noise': channel_noise,
            'qkd_session_id': qkd_session_id
        }
        
        db.session.add(file_share)
        db.session.flush()

        # Link telemetry entry to new share
        qkd_session = QKDSession.query.get(qkd_session_id)
        if qkd_session:
            qkd_session.share_id = file_share.id
            qkd_session.variant = qkd_variant
            qkd_session.original_file_id = file_id

        if entangled_required:
            basis_schedule = []
            for idx in range(4):
                basis_schedule.append({
                    'pair': idx + 1,
                    'alice_basis': random.choice(['Z', 'X']),
                    'bob_basis': random.choice(['Z', 'X'])
                })

            entanglement_strength = round(0.90 + random.random() * 0.08, 3)
            measured_correlation = round(0.94 + random.random() * 0.05, 3)

            entangled_session = EntangledAccessSession(
                share_id=file_share.id,
                file_id=shared_file.id,
                sender_id=user_id,
                recipient_id=recipient.id,
                status='pending',
                entanglement_strength=entanglement_strength,
                measured_correlation=measured_correlation
            )
            entangled_session.set_metadata({
                'basis_schedule': basis_schedule,
                'notes': 'Both parties must acknowledge entangled measurement results before download.'
            })
            db.session.add(entangled_session)
            file_share.status = 'entanglement_pending'
            share_metadata['entangled_access'] = True
            share_metadata['entanglement_strength'] = entanglement_strength
            share_metadata['entanglement_correlation'] = measured_correlation

        file_share.set_metadata(share_metadata)

        db.session.commit()
        
        print("=== QUANTUM FILE SHARING COMPLETE ===")
        print(f"Original file ID: {file_id}")
        print(f"Shared copy ID: {shared_file.id}")
        print(f"QKD shared key IDs: sender={sender_key_id}, recipient={recipient_key_id}")
        
        # Send real-time notification using background task
        from app import socketio

        sender = User.query.get(user_id)
        app = current_app._get_current_object()  # Get actual app instance

        sender_payload = {
            'message': f'You securely shared "{encrypted_file.original_filename}" with {recipient.username}',
            'recipient': recipient.username,
            'filename': encrypted_file.original_filename,
            'file_id': shared_file.id,
            'share_id': file_share.id,
            'timestamp': __import__('time').time()
        }

        print("[Notification] Starting background task for notifications")

        def send_notification():
            with app.app_context():
                try:
                    notify_file_shared(recipient.id, sender.username, encrypted_file.original_filename, shared_file.id)
                    socketio.emit('share_sent', sender_payload, room=f'user_{user_id}', namespace='/')
                    # Emit files_updated so frontend can refresh without polling
                    notify_files_updated(recipient.id, 'shared', shared_file.id, encrypted_file.original_filename, {'sender': sender.username})
                    notify_files_updated(user_id, 'sent', shared_file.id, encrypted_file.original_filename, {'recipient': recipient.username})
                    print("[Success] Background notifications dispatched")
                except Exception as notify_error:
                    current_app.logger.error(f"Notification dispatch failed: {notify_error}")

        socketio.start_background_task(send_notification)
        print("[Success] Background task started")
        
        response_payload = {
            'message': f'File shared with {recipient_username} using quantum-secure {qkd_metadata["protocol"]} protocol',
            'file_id': shared_file.id,
            'share_id': file_share.id,
            'filename': encrypted_file.original_filename,
            'recipient': recipient.username,
            'qkd_metadata': {
                'protocol': qkd_metadata['protocol'],
                'security_level': qkd_metadata['security_level'],
                'error_rate': f"{qkd_metadata['estimated_error_rate']:.2%}",
                'sifting_rate': f"{qkd_metadata['sifting_rate']:.2%}",
                'variant': qkd_variant,
                'channel_noise': channel_noise,
                'qkd_session_id': qkd_session_id
            }
        }

        if entangled_required:
            response_payload['entanglement'] = {
                'status': file_share.status,
                'strength': share_metadata['entanglement_strength'],
                'correlation': share_metadata['entanglement_correlation']
            }

        return jsonify(response_payload), 201
        
    except Exception as e:
        db.session.rollback()
        print(f"Share file error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Share file error: {str(e)}")
        return jsonify({'error': 'Failed to share file'}), 500


def _mark_share_deleted_by_sender(share, actor_user_id):
    """Hide a share from the sender while keeping recipient access intact"""
    shared_file = share.file

    share_metadata = share.get_metadata() or {}
    share_metadata['sender_deleted_at'] = datetime.utcnow().isoformat()
    share_metadata['sender_deleted_by_user_id'] = actor_user_id
    share.set_metadata(share_metadata)

    db.session.commit()

    print("[Success] Share hidden from sender")

    sender = share.sender
    recipient = share.recipient

    # Notify both parties so their UIs update in real-time
    try:
        notify_files_updated(sender.id, 'sender_hidden', shared_file.id if shared_file else None, shared_file.original_filename if shared_file else None)
        notify_files_updated(recipient.id, 'sender_hidden', shared_file.id if shared_file else None, shared_file.original_filename if shared_file else None)
    except Exception as notify_err:
        print(f"[Warning] Sender-hide notification failed: {notify_err}")

    return {
        'share_id': share.id,
        'file_id': shared_file.id if shared_file else None,
        'filename': shared_file.original_filename if shared_file else None,
        'recipient': recipient.username,
        'sender': sender.username,
        'status': share.status,
        'timestamp': datetime.utcnow().isoformat()
    }


def _revoke_share_for_all(share, actor_user_id):
    """Revoke a share entirely, removing recipient access"""
    recipient = share.recipient
    sender = share.sender
    shared_file = share.file

    file_removed = False
    if shared_file:
        file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], shared_file.encrypted_filename)
        if os.path.exists(file_path):
            os.remove(file_path)
            file_removed = True
            print(f"[Success] Removed shared payload from disk: {shared_file.encrypted_filename}")

        file_metadata = shared_file.get_metadata() or {}
        file_metadata['revoked_by_owner'] = True
        file_metadata['revoked_at'] = datetime.utcnow().isoformat()
        file_metadata['revoked_by_user_id'] = actor_user_id
        shared_file.set_metadata(file_metadata)

    share.status = 'revoked_by_owner'
    share_metadata = share.get_metadata() or {}
    share_metadata['revoked_at'] = datetime.utcnow().isoformat()
    share_metadata['revoked_by_user_id'] = actor_user_id
    share_metadata['payload_removed'] = file_removed
    share.set_metadata(share_metadata)

    if share.entangled_session:
        share.entangled_session.status = 'revoked_by_owner'

    db.session.commit()

    payload = {
        'share_id': share.id,
        'file_id': shared_file.id if shared_file else None,
        'filename': shared_file.original_filename if shared_file else None,
        'recipient': recipient.username,
        'sender': sender.username,
        'status': share.status,
        'timestamp': datetime.utcnow().isoformat()
    }

    from app import socketio
    app = current_app._get_current_object()

    def notify_revocation():
        with app.app_context():
            try:
                socketio.emit('share_revoked', {**payload, 'scope': 'recipient'}, room=f'user_{recipient.id}', namespace='/')
                socketio.emit('share_revoked', {**payload, 'scope': 'sender'}, room=f'user_{sender.id}', namespace='/')
                # Emit files_updated so frontend refreshes without polling
                notify_files_updated(recipient.id, 'revoked', payload.get('file_id'), payload.get('filename'))
                notify_files_updated(sender.id, 'revoked', payload.get('file_id'), payload.get('filename'))
                print("[Success] Revocation notifications dispatched")
            except Exception as notify_error:
                current_app.logger.error(f"Share revocation notification failed: {notify_error}")

    socketio.start_background_task(notify_revocation)

    return payload


@files_bp.route('/share/<int:share_id>', methods=['DELETE'])
@jwt_required()
def revoke_share(share_id):
    """Revoke a previously shared file"""
    try:
        user_id = int(get_jwt_identity())
        print(f"\n=== REVOKE SHARE REQUEST ===")
        print(f"User ID: {user_id}, Share ID: {share_id}")

        share = FileShare.query.get(share_id)
        if not share:
            print(f"[Error] Share {share_id} not found in database")
            return jsonify({'error': 'Share not found'}), 404

        if share.sender_id != user_id:
            print(f"[Error] User {user_id} tried to revoke share {share_id} owned by {share.sender_id}")
            return jsonify({'error': 'Unauthorized'}), 403

        # Determine scope of deletion
        scope = request.args.get('scope')
        if scope is None:
            json_payload = request.get_json(silent=True) or {}
            scope = json_payload.get('scope')
        scope = (scope or 'everyone').lower()

        if scope not in {'me', 'everyone', 'all'}:
            return jsonify({'error': 'Invalid scope. Use "me" or "everyone".'}), 400

        if scope == 'me':
            payload = _mark_share_deleted_by_sender(share, user_id)
            message = 'Share hidden from sender'
        else:
            payload = _revoke_share_for_all(share, user_id)
            message = 'Share revoked for everyone'

        return jsonify({'message': message, 'share': payload}), 200

    except Exception as e:
        db.session.rollback()
        print(f"[Error] Revoke share error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Revoke share error: {str(e)}")
        return jsonify({'error': 'Failed to revoke share'}), 500


@files_bp.route('/delete/<int:file_id>', methods=['DELETE'])
@jwt_required()
def delete_file(file_id):
    """Delete a file (smart deletion for shared files)"""
    try:
        user_id = int(get_jwt_identity())  # Convert to int
        
        print(f"\n=== DELETE FILE REQUEST ===")
        print(f"User ID: {user_id}, File ID: {file_id}")
        
        encrypted_file = EncryptedFile.query.get(file_id)
        if not encrypted_file:
            print(f"[Error] File {file_id} not found in database")
            return jsonify({'error': 'File not found'}), 404

        is_owner = encrypted_file.owner_id == user_id

        if not is_owner:
            # Sender removing their shared entry (hide only)
            share_for_sender = FileShare.query.filter_by(file_id=file_id, sender_id=user_id).first()
            if share_for_sender:
                print(f"[Info] Sender {user_id} deleting shared entry {share_for_sender.id} (hide only)")
                payload = _mark_share_deleted_by_sender(share_for_sender, user_id)
                return jsonify({'message': 'Share hidden from sender', 'share': payload}), 200

            print(f"[Error] Unauthorized delete attempt by user {user_id} on file {file_id}")
            return jsonify({'error': 'Unauthorized'}), 403
        
        print(f"File: {encrypted_file.original_filename}")
        print(f"Is shared copy: {encrypted_file.shared_copy_of is not None}")
        
        # Delete physical file from disk
        file_path = os.path.join(current_app.config['UPLOAD_FOLDER'], encrypted_file.encrypted_filename)
        if os.path.exists(file_path):
            os.remove(file_path)
            print(f"[Success] Deleted physical file: {encrypted_file.encrypted_filename}")
        else:
            print(f"[Warning] Physical file not found: {file_path}")
        
        # If this is an original file that was shared, delete associated FileShare records
        # but DON'T delete the shared copies (they belong to recipients)
        if encrypted_file.shared_copy_of is None:
            # This is an original file - check if it was shared
            shares_as_original = FileShare.query.filter(
                FileShare.file_id != file_id  # Shares point to shared copy, not original
            ).join(EncryptedFile, FileShare.file_id == EncryptedFile.id).filter(
                EncryptedFile.shared_copy_of == file_id
            ).all()
            
            if shares_as_original:
                print(f"[Info] This original file has {len(shares_as_original)} shared copies")
                print(f"[Info] Shared copies will remain with recipients")
        
        # Delete FileShare records where this file is involved
        # (either as sender or as the shared file itself)
        shares_to_update = FileShare.query.filter_by(file_id=file_id).all()
        is_shared_copy = encrypted_file.shared_copy_of is not None

        if is_shared_copy:
            print(f"Shared copy delete detected. Updating {len(shares_to_update)} FileShare record(s)")
            for share in shares_to_update:
                metadata = share.get_metadata() or {}
                metadata['recipient_deleted_at'] = datetime.utcnow().isoformat()
                metadata['recipient_deleted_by_user_id'] = user_id
                share.set_metadata(metadata)
                share.status = 'deleted_by_recipient'
                if share.entangled_session:
                    share.entangled_session.status = 'cancelled_by_recipient'
                print(f"Updated FileShare {share.id} status to deleted_by_recipient")

            metadata = encrypted_file.get_metadata() or {}
            metadata['deleted_by_recipient'] = True
            metadata['deleted_at'] = datetime.utcnow().isoformat()
            metadata['deleted_by_user_id'] = user_id
            encrypted_file.set_metadata(metadata)

            print(f"Marked shared EncryptedFile {encrypted_file.id} as deleted by recipient")
        else:
            for share in shares_to_update:
                db.session.delete(share)
                print(f"[Delete] Deleted FileShare record: {share.id}")
            db.session.delete(encrypted_file)

        db.session.commit()
        
        # Emit files_updated so frontend refreshes without polling
        notify_files_updated(user_id, 'deleted', file_id, encrypted_file.original_filename)

        # Notify the OTHER party too so their UI updates in real-time
        if is_shared_copy:
            # Recipient deleted → notify the sender
            for share in shares_to_update:
                if share.sender_id and share.sender_id != user_id:
                    notify_files_updated(share.sender_id, 'recipient_deleted', file_id, encrypted_file.original_filename, {'recipient': User.query.get(user_id).username if User.query.get(user_id) else f'User#{user_id}'})
        else:
            # Owner deleted original → notify all recipients of shared copies
            shared_copies = EncryptedFile.query.filter_by(shared_copy_of=file_id).all()
            for copy in shared_copies:
                if copy.owner_id != user_id:
                    notify_files_updated(copy.owner_id, 'original_deleted', copy.id, copy.original_filename, {'sender': User.query.get(user_id).username if User.query.get(user_id) else f'User#{user_id}'})

        print(f"[Success] File deleted successfully")
        print("=== DELETE COMPLETE ===\n")
        
        return jsonify({'message': 'File deleted successfully'}), 200
        
    except Exception as e:
        db.session.rollback()
        print(f"[Error] Delete file error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Delete file error: {str(e)}")
        return jsonify({'error': 'Failed to delete file'}), 500


# ==============================================================================
# MANUAL DECRYPTION ENDPOINT
# ==============================================================================

@files_bp.route('/manual-decrypt', methods=['POST'])
@jwt_required()
def manual_decrypt():
    """
    Manually decrypt an uploaded encrypted file using a provided key.
    
    This endpoint allows users to:
    1. Upload a raw .enc file (or any encrypted file from this platform)
    2. Upload/provide the decryption key
    3. Receive the decrypted file
    
    Use cases:
    - Disaster recovery (database lost but user has key backup)
    - Key verification (test that exported keys work)
    - Offline portability (decrypt files outside normal flow)
    
    Accepts multipart/form-data with:
    - encrypted_file: The encrypted file (.enc)
    - key_file: The decryption key file (optional if key_text provided)
    - key_text: The decryption key as text/base64 (optional if key_file provided)
    - original_filename: Optional hint for the decrypted filename
    
    Returns:
    - The decrypted file as a download
    """
    from utils.file_manager import manual_decrypt_file
    import io
    
    try:
        user_id = int(get_jwt_identity())
        print(f"\n=== MANUAL DECRYPT REQUEST ===")
        print(f"User ID: {user_id}")
        
        # Check for encrypted file
        if 'encrypted_file' not in request.files:
            return jsonify({'error': 'No encrypted file provided'}), 400
        
        encrypted_file = request.files['encrypted_file']
        if encrypted_file.filename == '':
            return jsonify({'error': 'No encrypted file selected'}), 400
        
        # Get key data from either file or text input
        key_data = None
        key_source = None
        
        if 'key_file' in request.files and request.files['key_file'].filename:
            key_file = request.files['key_file']
            key_data = key_file.read()
            key_source = f"file: {key_file.filename}"
            print(f"Key source: uploaded file ({len(key_data)} bytes)")
        elif request.form.get('key_text'):
            key_text = request.form.get('key_text').strip()
            key_data = key_text.encode('utf-8')
            key_source = "text input"
            print(f"Key source: text input ({len(key_data)} bytes)")
        else:
            return jsonify({'error': 'No decryption key provided. Upload a key file or provide key text.'}), 400
        
        # Read encrypted file data
        encrypted_data = encrypted_file.read()
        encrypted_size = len(encrypted_data)
        print(f"Encrypted file: {encrypted_file.filename} ({encrypted_size} bytes)")
        
        # Validate file size (max 100MB)
        max_size = current_app.config.get('MAX_CONTENT_LENGTH', 100 * 1024 * 1024)
        if encrypted_size > max_size:
            return jsonify({'error': f'File too large. Maximum size is {max_size // (1024*1024)}MB'}), 413
        
        # Get optional parameters
        original_filename = request.form.get('original_filename', '')
        encryption_hint = request.form.get('encryption_hint', 'auto')
        
        # Perform decryption
        print(f"Attempting decryption with hint: {encryption_hint}")
        try:
            decrypted_data, detection_info = manual_decrypt_file(
                encrypted_data=encrypted_data,
                key_data=key_data,
                encryption_hint=encryption_hint
            )
        except ValueError as e:
            print(f"Decryption failed: {str(e)}")
            return jsonify({
                'error': 'Decryption failed',
                'details': str(e),
                'hint': 'Ensure you are using the correct key for this file'
            }), 400
        
        # Determine output filename
        if original_filename:
            output_filename = original_filename
        elif encrypted_file.filename.endswith('.enc'):
            output_filename = encrypted_file.filename[:-4]  # Remove .enc
        else:
            output_filename = f"decrypted_{encrypted_file.filename}"
        
        print(f"[Success] Decryption successful!")
        print(f"   Format detected: {detection_info.get('detected_format')}")
        print(f"   Key type: {detection_info.get('key_type')}")
        print(f"   Output size: {len(decrypted_data)} bytes")
        print(f"   Output filename: {output_filename}")
        print("=== END MANUAL DECRYPT ===\n")
        
        # Return decrypted file as download
        return send_file(
            io.BytesIO(decrypted_data),
            as_attachment=True,
            download_name=output_filename,
            mimetype='application/octet-stream'
        )
        
    except Exception as e:
        print(f"[Error] Manual decrypt error: {str(e)}")
        import traceback
        traceback.print_exc()
        current_app.logger.error(f"Manual decrypt error: {str(e)}")
        return jsonify({'error': 'Decryption failed', 'details': str(e)}), 500


@files_bp.route('/manual-decrypt/info', methods=['GET'])
@jwt_required()
def manual_decrypt_info():
    """
    Get information about the manual decryption feature.
    
    Returns supported encryption formats and key types.
    """
    return jsonify({
        'feature': 'Manual File Decryption',
        'description': 'Decrypt encrypted files (.enc) using your own keys without requiring database records',
        'supported_formats': {
            'rsa_hybrid': {
                'name': 'RSA Hybrid (RSA + AES)',
                'key_type': 'RSA Private Key (PEM format)',
                'description': 'Files encrypted with RSA public key'
            },
            'aes_gcm': {
                'name': 'AES-256-GCM',
                'key_type': 'QKD/Entanglement Key (32+ bytes)',
                'description': 'Quantum-encrypted files (newer format with authentication)'
            },
            'aes_cbc': {
                'name': 'AES-256-CBC',
                'key_type': 'QKD/Entanglement Key (32+ bytes)',
                'description': 'Legacy quantum-encrypted files'
            }
        },
        'usage': {
            'endpoint': 'POST /api/files/manual-decrypt',
            'content_type': 'multipart/form-data',
            'fields': {
                'encrypted_file': 'The encrypted .enc file (required)',
                'key_file': 'Decryption key as file upload (optional)',
                'key_text': 'Decryption key as text/base64 (optional)',
                'original_filename': 'Suggested filename for output (optional)',
                'encryption_hint': 'Format hint: auto, rsa, qkd, aes-gcm, aes-cbc (optional)'
            }
        },
        'notes': [
            'Either key_file or key_text must be provided',
            'Keys are processed in-memory only and never stored',
            'Format is auto-detected based on key type and file structure',
            'PQC hybrid files require all 3 keys (use dedicated endpoint)'
        ]
    }), 200
