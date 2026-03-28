# config.py
# Configuration settings for Quantum Encryption Backend

import os
from datetime import timedelta


# Stable development secrets (only used when env vars are not set and not in production)
_DEV_SECRET_KEY = 'quantum-dev-secret-key-do-not-use-in-production-abc123'
_DEV_JWT_SECRET_KEY = 'quantum-dev-jwt-secret-do-not-use-in-production-xyz789'


def _require_env(name: str, *, dev_default: str = None) -> str:
    """
    Return the environment variable value.
    In development (FLASK_ENV != 'production') uses a stable default if provided.
    In production the variable MUST be set or the app will refuse to start.
    """
    value = os.environ.get(name)
    if value:
        return value

    is_production = os.environ.get('FLASK_ENV', '').lower() == 'production'
    if is_production:
        raise RuntimeError(
            f"SECURITY ERROR: Environment variable '{name}' is required in production but not set."
        )

    # Development fallback – use stable secret so tokens survive restarts
    if dev_default:
        print(f"[Warning] {name} not set. Using development default (do NOT use in production).")
        return dev_default

    raise RuntimeError(f"Environment variable '{name}' is required but not set.")


class Config:
    """Base configuration"""
    
    # Flask
    SECRET_KEY = _require_env('SECRET_KEY', dev_default=_DEV_SECRET_KEY)
    
    # Database
    BASE_DIR = os.path.abspath(os.path.dirname(__file__))
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL') or \
        f'sqlite:///{os.path.join(BASE_DIR, "database.db")}'
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    
    # JWT - Enhanced Security Configuration
    JWT_SECRET_KEY = _require_env('JWT_SECRET_KEY', dev_default=_DEV_JWT_SECRET_KEY)
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=1)  # Reduced from 24h for better security
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=7)  # Reduced from 30 days
    
    # JWT Cookie Settings (httpOnly for XSS protection)
    JWT_TOKEN_LOCATION = ['headers', 'cookies']  # Support both header and cookie
    JWT_COOKIE_SECURE = os.environ.get('FLASK_ENV') == 'production'  # HTTPS only in production
    JWT_COOKIE_CSRF_PROTECT = True  # Enable CSRF protection for cookies
    JWT_COOKIE_SAMESITE = 'Lax'  # Prevent CSRF from cross-site requests
    JWT_ACCESS_COOKIE_NAME = 'access_token_cookie'
    JWT_REFRESH_COOKIE_NAME = 'refresh_token_cookie'
    JWT_ACCESS_COOKIE_PATH = '/api/'
    JWT_REFRESH_COOKIE_PATH = '/api/auth/refresh'
    
    # Additional JWT Security
    JWT_ERROR_MESSAGE_KEY = 'error'  # Consistent error key
    JWT_BLACKLIST_ENABLED = True  # Enable token revocation
    JWT_BLACKLIST_TOKEN_CHECKS = ['access', 'refresh']
    
    # File Upload
    UPLOAD_FOLDER = os.path.join(BASE_DIR, 'uploads')
    MAX_CONTENT_LENGTH = 100 * 1024 * 1024  # 100MB max file size
    ALLOWED_EXTENSIONS = {'txt', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'doc', 'docx', 'zip', 'csv', 'json'}
    
    # CORS
    CORS_ORIGINS = ['http://localhost:5173', 'http://localhost:3000']  # React dev servers
    
    # SocketIO
    SOCKETIO_ASYNC_MODE = 'threading'
    
    # Quantum Settings
    QUANTUM_KEY_EXPIRY_DAYS = 30
    QKD_ERROR_RATE_THRESHOLD = 0.11  # 11% - above this indicates potential eavesdropping
    
    @staticmethod
    def init_app(app):
        """Initialize application with config"""
        os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)
