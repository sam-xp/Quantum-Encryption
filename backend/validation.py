# validation.py
# Input validation schemas for API endpoints using Marshmallow

from marshmallow import Schema, fields, validate, validates, ValidationError
import re


class BaseSchema(Schema):
    """Base schema with common error handling"""
    
    class Meta:
        strict = True


# ============================================================================
# Authentication Schemas
# ============================================================================

class RegisterSchema(BaseSchema):
    """Validation schema for user registration"""
    
    username = fields.Str(
        required=True,
        validate=[
            validate.Length(min=3, max=50, error="Username must be 3-50 characters"),
            validate.Regexp(
                r'^[a-zA-Z0-9_-]+$',
                error="Username can only contain letters, numbers, underscores, and hyphens"
            )
        ]
    )
    email = fields.Email(
        required=True,
        validate=validate.Length(max=120, error="Email must be under 120 characters")
    )
    password = fields.Str(
        required=True,
        validate=validate.Length(min=8, max=128, error="Password must be 8-128 characters"),
        load_only=True
    )


class LoginSchema(BaseSchema):
    """Validation schema for user login"""
    
    username = fields.Str(
        required=True,
        validate=validate.Length(min=1, max=120, error="Username/email is required")
    )
    password = fields.Str(
        required=True,
        validate=validate.Length(min=1, max=128, error="Password is required"),
        load_only=True
    )


# ============================================================================
# Key Generation Schemas
# ============================================================================

class RSAKeyGenerationSchema(BaseSchema):
    """Validation schema for RSA key generation"""
    
    keySize = fields.Int(
        load_default=2048,
        validate=validate.OneOf([1024, 2048, 4096], error="Key size must be 1024, 2048, or 4096 bits")
    )


class QKDKeyGenerationSchema(BaseSchema):
    """Validation schema for QKD key generation"""
    
    keyLength = fields.Int(
        load_default=256,
        validate=validate.Range(min=64, max=1024, error="Key length must be 64-1024 bits")
    )


class EntanglementKeySchema(BaseSchema):
    """Validation schema for entanglement key generation"""
    
    keySize = fields.Int(
        load_default=256,
        validate=validate.Range(min=64, max=512, error="Key size must be 64-512 bits")
    )


class PQCKeyGenerationSchema(BaseSchema):
    """Validation schema for PQC key generation (empty but extensible)"""
    pass


# ============================================================================
# File Operation Schemas
# ============================================================================

class FileShareSchema(BaseSchema):
    """Validation schema for file sharing"""
    
    file_id = fields.Int(required=True, validate=validate.Range(min=1))
    recipient_username = fields.Str(
        required=True,
        validate=validate.Length(min=1, max=50, error="Recipient username is required")
    )
    quantum_options = fields.Dict(keys=fields.Str(), values=fields.Raw(), load_default={})
    
    @validates('quantum_options')
    def validate_quantum_options(self, value):
        """Validate quantum options structure"""
        allowed_keys = {'qkd_variant', 'channel_noise', 'entangled_access'}
        for key in value.keys():
            if key not in allowed_keys:
                raise ValidationError(f"Unknown quantum option: {key}")
        
        if 'channel_noise' in value:
            noise = value['channel_noise']
            if not isinstance(noise, (int, float)) or noise < 0 or noise > 0.15:
                raise ValidationError("channel_noise must be between 0 and 0.15")
        
        if 'qkd_variant' in value:
            variant = value['qkd_variant']
            if variant not in {'bb84', 'bb84+decoy', 'bb84_decoy', 'decoy'}:
                raise ValidationError("Invalid QKD variant")


# ============================================================================
# Quantum Lab Schemas
# ============================================================================

class CHSHTestSchema(BaseSchema):
    """Validation schema for CHSH Bell test"""
    
    trials = fields.Int(
        load_default=500,
        validate=validate.Range(min=100, max=2000, error="Trials must be 100-2000")
    )


class FullQKDSchema(BaseSchema):
    """Validation schema for full QKD key generation"""
    
    key_length = fields.Int(
        load_default=256,
        validate=validate.Range(min=64, max=1024, error="Key length must be 64-1024 bits")
    )
    use_decoy = fields.Bool(load_default=True)
    error_correction = fields.Bool(load_default=True)
    privacy_amplification = fields.Bool(load_default=True)
    channel_noise = fields.Float(
        load_default=0.0,
        validate=validate.Range(min=0.0, max=0.15, error="Channel noise must be 0-0.15")
    )


class SecurityAnalysisSchema(BaseSchema):
    """Validation schema for security parameter analysis"""
    
    key_length = fields.Int(
        load_default=256,
        validate=validate.Range(min=32, max=4096)
    )
    qber = fields.Float(
        load_default=0.05,
        validate=validate.Range(min=0.0, max=1.0, error="QBER must be 0-1")
    )
    leaked_bits = fields.Int(load_default=0, validate=validate.Range(min=0))
    final_key_length = fields.Int(load_default=256, validate=validate.Range(min=32))


class QRNGSchema(BaseSchema):
    """Validation schema for quantum random number generation"""
    
    length = fields.Int(
        load_default=32,
        validate=validate.Range(min=1, max=1024, error="Length must be 1-1024 bytes")
    )
    backend = fields.Str(
        load_default='qiskit',
        validate=validate.OneOf(['qiskit', 'system'], error="Backend must be 'qiskit' or 'system'")
    )


# ============================================================================
# Helper Functions
# ============================================================================

def validate_request(schema_class, data):
    """
    Validate request data against a schema.
    
    Args:
        schema_class: Marshmallow schema class
        data: Dictionary of request data
        
    Returns:
        tuple: (validated_data, errors)
    """
    schema = schema_class()
    try:
        validated = schema.load(data or {})
        return validated, None
    except ValidationError as e:
        return None, e.messages


# Convenience instances for import
register_schema = RegisterSchema()
login_schema = LoginSchema()
rsa_key_schema = RSAKeyGenerationSchema()
qkd_key_schema = QKDKeyGenerationSchema()
entanglement_key_schema = EntanglementKeySchema()
file_share_schema = FileShareSchema()
chsh_test_schema = CHSHTestSchema()
full_qkd_schema = FullQKDSchema()
security_analysis_schema = SecurityAnalysisSchema()
qrng_schema = QRNGSchema()
