# models.py
# Database models for Quantum Encryption Platform

from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
from werkzeug.security import generate_password_hash, check_password_hash
import json

db = SQLAlchemy()

class User(db.Model):
    """User model for authentication and ownership"""
    __tablename__ = 'users'
    
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False, index=True)
    email = db.Column(db.String(120), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_login = db.Column(db.DateTime)
    
    # Relationships
    quantum_keys = db.relationship('QuantumKey', backref='owner', lazy='dynamic', cascade='all, delete-orphan')
    encrypted_files = db.relationship('EncryptedFile', backref='owner', lazy='dynamic', cascade='all, delete-orphan')
    sent_shares = db.relationship('FileShare', foreign_keys='FileShare.sender_id', backref='sender', lazy='dynamic')
    received_shares = db.relationship('FileShare', foreign_keys='FileShare.recipient_id', backref='recipient', lazy='dynamic')
    qkd_sessions_sent = db.relationship('QKDSession', foreign_keys='QKDSession.sender_id', backref='sender_user', lazy='dynamic')
    qkd_sessions_received = db.relationship('QKDSession', foreign_keys='QKDSession.recipient_id', backref='recipient_user', lazy='dynamic')
    entropy_logs = db.relationship('QuantumEntropyLog', backref='requestor', lazy='dynamic')
    
    def set_password(self, password):
        """Hash and set password"""
        self.password_hash = generate_password_hash(password)
    
    def check_password(self, password):
        """Verify password"""
        return check_password_hash(self.password_hash, password)
    
    def to_dict(self):
        """Convert user to dictionary"""
        return {
            'id': self.id,
            'username': self.username,
            'email': self.email,
            'created_at': self.created_at.isoformat(),
            'last_login': self.last_login.isoformat() if self.last_login else None
        }
    
    def __repr__(self):
        return f'<User {self.username}>'


class QuantumKey(db.Model):
    """Quantum keys generated and stored for users"""
    __tablename__ = 'quantum_keys'
    
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    key_type = db.Column(db.String(50), nullable=False)  # 'rsa_private', 'rsa_public', 'qkd_shared', 'entanglement_alice', 'entanglement_bob'
    key_name = db.Column(db.String(100), nullable=False)
    key_data = db.Column(db.LargeBinary, nullable=False)  # Actual key bytes
    key_metadata = db.Column(db.Text)  # JSON metadata about quantum generation
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    expires_at = db.Column(db.DateTime)
    
    def set_metadata(self, metadata_dict):
        """Store metadata as JSON"""
        self.key_metadata = json.dumps(metadata_dict)
    
    def get_metadata(self):
        """Retrieve metadata as dictionary"""
        return json.loads(self.key_metadata) if self.key_metadata else {}
    
    def to_dict(self):
        """Convert key to dictionary"""
        return {
            'id': self.id,
            'key_type': self.key_type,
            'key_name': self.key_name,
            'metadata': self.get_metadata(),
            'created_at': self.created_at.isoformat(),
            'expires_at': self.expires_at.isoformat() if self.expires_at else None
        }
    
    def __repr__(self):
        return f'<QuantumKey {self.key_name} ({self.key_type})>'


class EncryptedFile(db.Model):
    """Encrypted files stored in the system"""
    __tablename__ = 'encrypted_files'
    
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    original_filename = db.Column(db.String(255), nullable=False)
    encrypted_filename = db.Column(db.String(255), unique=True, nullable=False)  # Hashed filename on disk
    encryption_type = db.Column(db.String(50), nullable=False)  # 'rsa', 'qkd', 'entanglement'
    file_size = db.Column(db.Integer, nullable=False)
    file_hash = db.Column(db.String(64))  # SHA-256 hash
    encryption_metadata = db.Column(db.Text)  # JSON metadata about encryption
    shared_copy_of = db.Column(db.Integer, db.ForeignKey('encrypted_files.id'))  # If this is a re-encrypted copy for sharing
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    
    # Relationships
    shares = db.relationship('FileShare', backref='file', lazy='dynamic', cascade='all, delete-orphan')
    
    def set_metadata(self, metadata_dict):
        """Store metadata as JSON"""
        self.encryption_metadata = json.dumps(metadata_dict)
    
    def get_metadata(self):
        """Retrieve metadata as dictionary"""
        return json.loads(self.encryption_metadata) if self.encryption_metadata else {}
    
    def to_dict(self):
        """Convert file to dictionary"""
        return {
            'id': self.id,
            'original_filename': self.original_filename,
            'encryption_type': self.encryption_type,
            'file_size': self.file_size,
            'file_hash': self.file_hash,
            'metadata': self.get_metadata(),
            'created_at': self.created_at.isoformat()
        }
    
    def __repr__(self):
        return f'<EncryptedFile {self.original_filename}>'


class FileShare(db.Model):
    """File sharing/transfer records between users"""
    __tablename__ = 'file_shares'
    
    id = db.Column(db.Integer, primary_key=True)
    file_id = db.Column(db.Integer, db.ForeignKey('encrypted_files.id'), nullable=False, index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    shared_key_id = db.Column(db.Integer, db.ForeignKey('quantum_keys.id'))  # Optional: shared quantum key
    status = db.Column(db.String(20), default='pending')  # 'pending', 'accepted', 'downloaded', 'expired', 'rejected'
    share_metadata = db.Column(db.Text)  # JSON metadata about the share
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    downloaded_at = db.Column(db.DateTime)
    
    # Relationship to shared key
    shared_key = db.relationship('QuantumKey', foreign_keys=[shared_key_id])
    entangled_session = db.relationship('EntangledAccessSession', backref='share', uselist=False, cascade='all, delete-orphan')
    qkd_sessions = db.relationship('QKDSession', backref='share', lazy='dynamic', passive_deletes=True)
    
    def set_metadata(self, metadata_dict):
        """Store metadata as JSON"""
        self.share_metadata = json.dumps(metadata_dict)
    
    def get_metadata(self):
        """Retrieve metadata as dictionary"""
        return json.loads(self.share_metadata) if self.share_metadata else {}
    
    def to_dict(self, include_file=True, include_users=True):
        """Convert share to dictionary"""
        result = {
            'id': self.id,
            'status': self.status,
            'created_at': self.created_at.isoformat(),
            'downloaded_at': self.downloaded_at.isoformat() if self.downloaded_at else None,
            'metadata': self.get_metadata()
        }
        
        if include_file and self.file:
            result['file'] = self.file.to_dict()
        
        if include_users:
            result['sender'] = {
                'id': self.sender.id,
                'username': self.sender.username
            }
            result['recipient'] = {
                'id': self.recipient.id,
                'username': self.recipient.username
            }
        
        if self.shared_key:
            result['shared_key'] = self.shared_key.to_dict()

        if self.entangled_session:
            result['entanglement'] = self.entangled_session.to_dict()

        if self.qkd_sessions.count():
            sessions = sorted(self.qkd_sessions.all(), key=lambda s: s.created_at or datetime.utcnow(), reverse=True)
            result['qkd_sessions'] = [session.to_dict(compact=True) for session in sessions]
        
        return result
    
    def __repr__(self):
        return f'<FileShare {self.id} ({self.status})>'


class QKDSession(db.Model):
    """Telemetry for quantum key distribution runs"""
    __tablename__ = 'qkd_sessions'

    id = db.Column(db.Integer, primary_key=True)
    share_id = db.Column(db.Integer, db.ForeignKey('file_shares.id', ondelete='SET NULL'), index=True, nullable=True)
    original_file_id = db.Column(db.Integer, index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    protocol = db.Column(db.String(64), default='BB84')
    variant = db.Column(db.String(64))
    security_level = db.Column(db.String(32))
    error_rate = db.Column(db.Float)
    sifting_rate = db.Column(db.Float)
    channel_noise = db.Column(db.Float)
    telemetry_blob = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_telemetry(self, payload):
        self.telemetry_blob = json.dumps(payload)

    def get_telemetry(self):
        return json.loads(self.telemetry_blob) if self.telemetry_blob else {}

    def to_dict(self, compact=False):
        data = {
            'id': self.id,
            'share_id': self.share_id,
            'original_file_id': self.original_file_id,
            'sender_id': self.sender_id,
            'recipient_id': self.recipient_id,
            'protocol': self.protocol,
            'variant': self.variant,
            'security_level': self.security_level,
            'error_rate': self.error_rate,
            'sifting_rate': self.sifting_rate,
            'channel_noise': self.channel_noise,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

        if not compact:
            data['telemetry'] = self.get_telemetry()

        return data

    def __repr__(self):
        variant = self.variant or 'standard'
        return f'<QKDSession {self.protocol}:{variant} #{self.id}>'


class QuantumEntropyLog(db.Model):
    """Audit log for quantum entropy requests"""
    __tablename__ = 'quantum_entropy_logs'

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), index=True)
    length = db.Column(db.Integer, nullable=False)
    entropy_bits = db.Column(db.Integer, nullable=False)
    entropy_source = db.Column(db.String(64), default='simulated_qc')
    sample_b64 = db.Column(db.Text)
    request_metadata = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def set_metadata(self, payload):
        self.request_metadata = json.dumps(payload)

    def get_metadata(self):
        return json.loads(self.request_metadata) if self.request_metadata else {}

    def to_dict(self):
        return {
            'id': self.id,
            'user_id': self.user_id,
            'length': self.length,
            'entropy_bits': self.entropy_bits,
            'entropy_source': self.entropy_source,
            'sample_b64': self.sample_b64,
            'metadata': self.get_metadata(),
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

    def __repr__(self):
        return f'<QuantumEntropyLog {self.length} bytes>'


class EntangledAccessSession(db.Model):
    """Co-sign workflow backed by simulated Bell pairs"""
    __tablename__ = 'entangled_access_sessions'

    id = db.Column(db.Integer, primary_key=True)
    share_id = db.Column(db.Integer, db.ForeignKey('file_shares.id'), unique=True)
    file_id = db.Column(db.Integer, db.ForeignKey('encrypted_files.id'), index=True)
    sender_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    recipient_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False, index=True)
    status = db.Column(db.String(32), default='pending')
    sender_confirmed_at = db.Column(db.DateTime)
    recipient_confirmed_at = db.Column(db.DateTime)
    entanglement_strength = db.Column(db.Float)
    measured_correlation = db.Column(db.Float)
    metadata_blob = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    unlocked_at = db.Column(db.DateTime)

    sender = db.relationship('User', foreign_keys=[sender_id], backref='entangled_sessions_sent', lazy='joined')
    recipient = db.relationship('User', foreign_keys=[recipient_id], backref='entangled_sessions_received', lazy='joined')
    file_ref = db.relationship('EncryptedFile', foreign_keys=[file_id], lazy='joined')

    def set_metadata(self, payload):
        self.metadata_blob = json.dumps(payload)

    def get_metadata(self):
        return json.loads(self.metadata_blob) if self.metadata_blob else {}

    def to_dict(self):
        return {
            'id': self.id,
            'share_id': self.share_id,
            'file_id': self.file_id,
            'sender_id': self.sender_id,
            'recipient_id': self.recipient_id,
            'status': self.status,
            'sender_confirmed_at': self.sender_confirmed_at.isoformat() if self.sender_confirmed_at else None,
            'recipient_confirmed_at': self.recipient_confirmed_at.isoformat() if self.recipient_confirmed_at else None,
            'entanglement_strength': self.entanglement_strength,
            'measured_correlation': self.measured_correlation,
            'metadata': self.get_metadata(),
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'unlocked_at': self.unlocked_at.isoformat() if self.unlocked_at else None
        }

    def __repr__(self):
        return f'<EntangledAccessSession share={self.share_id} status={self.status}>'


class EveInterceptionSession(db.Model):
    """
    Tracks Eve (eavesdropper) interception attempts for multi-device demo mode.
    
    This model stores data for the live attack demonstration where one device
    acts as Eve and attempts to intercept the quantum channel between Alice and Bob.
    """
    __tablename__ = 'eve_interception_sessions'
    
    id = db.Column(db.Integer, primary_key=True)
    
    # The QKD session being intercepted (if any)
    qkd_session_id = db.Column(db.Integer, db.ForeignKey('qkd_sessions.id'), nullable=True, index=True)
    
    # The user acting as Eve (None for simulated Eve)
    eve_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True, index=True)
    
    # The users being attacked (Alice and Bob)
    alice_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True, index=True)
    bob_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True, index=True)
    
    # Interception parameters
    interception_rate = db.Column(db.Float, default=0.0)  # 0.0 - 1.0 (default 0 = passive)
    mode = db.Column(db.String(32), default='simulated')  # 'simulated' or 'live_demo'
    
    # Results
    qubits_intercepted = db.Column(db.Integer, default=0)
    qubits_total = db.Column(db.Integer, default=0)
    correct_basis_guesses = db.Column(db.Integer, default=0)
    errors_induced = db.Column(db.Integer, default=0)
    bits_learned = db.Column(db.Integer, default=0)
    
    # Detection results
    qber_observed = db.Column(db.Float)
    qber_from_eve = db.Column(db.Float)
    eve_detected = db.Column(db.Boolean, default=False)
    detection_confidence = db.Column(db.Float)
    
    # Status
    status = db.Column(db.String(32), default='active')  # 'active', 'completed', 'aborted'
    # Creator (session host) - set when session is created and preserved even if they temporarily leave
    creator_user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True, index=True)
    
    # Detailed log (JSON)
    interception_log = db.Column(db.Text)
    
    # Timestamps
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    completed_at = db.Column(db.DateTime)
    
    # Relationships
    eve_user = db.relationship('User', foreign_keys=[eve_user_id], backref='eve_sessions', lazy='joined')
    alice_user = db.relationship('User', foreign_keys=[alice_user_id], lazy='joined')
    bob_user = db.relationship('User', foreign_keys=[bob_user_id], lazy='joined')
    creator_user = db.relationship('User', foreign_keys=[creator_user_id], lazy='joined')
    
    def set_log(self, payload):
        self.interception_log = json.dumps(payload)
    
    def get_log(self):
        return json.loads(self.interception_log) if self.interception_log else {}
    
    def to_dict(self, include_log=False):
        result = {
            'id': self.id,
            'qkd_session_id': self.qkd_session_id,
            'eve_user_id': self.eve_user_id,
            'alice_user_id': self.alice_user_id,
            'bob_user_id': self.bob_user_id,
            'interception_rate': self.interception_rate,
            'mode': self.mode,
            'stats': {
                'qubits_intercepted': self.qubits_intercepted,
                'qubits_total': self.qubits_total,
                'correct_basis_guesses': self.correct_basis_guesses,
                'errors_induced': self.errors_induced,
                'bits_learned': self.bits_learned
            },
            'detection': {
                'qber_observed': self.qber_observed,
                'qber_from_eve': self.qber_from_eve,
                'eve_detected': self.eve_detected,
                'detection_confidence': self.detection_confidence
            },
            'status': self.status,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'completed_at': self.completed_at.isoformat() if self.completed_at else None
        }
        
        if include_log:
            result['log'] = self.get_log()
        
        return result
    
    def __repr__(self):
        return f'<EveInterceptionSession #{self.id} rate={self.interception_rate} detected={self.eve_detected}>'
