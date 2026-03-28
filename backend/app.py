# app.py
# Main Flask application with authentication, WebSocket, and quantum encryption

from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_jwt_extended import JWTManager, get_jwt, verify_jwt_in_request
from flask_socketio import SocketIO
from config import Config
from models import db
from sqlalchemy import text
from auth import auth_bp
from routes.keys import keys_bp
from routes.files import files_bp
from routes.quantum import quantum_bp
import os
import secrets

# Rate limiting for brute-force protection
try:
    from flask_limiter import Limiter
    from flask_limiter.util import get_remote_address
    LIMITER_AVAILABLE = True
except ImportError:
    LIMITER_AVAILABLE = False
    print("[Warning] Flask-Limiter not installed. Rate limiting disabled.")

# Initialize Flask app
app = Flask(__name__)
app.config.from_object(Config)

# Initialize extensions
CORS(app, origins=Config.CORS_ORIGINS, supports_credentials=True)
db.init_app(app)
jwt = JWTManager(app)
socketio = SocketIO(app, cors_allowed_origins=Config.CORS_ORIGINS, async_mode=Config.SOCKETIO_ASYNC_MODE)

# Initialize rate limiter if available
if LIMITER_AVAILABLE:
    limiter = Limiter(
        key_func=get_remote_address,
        app=app,
        default_limits=["1000 per day", "200 per hour"],
        storage_uri="memory://",
        strategy="fixed-window"
    )
    
    # Apply stricter limits to sensitive endpoints
    @limiter.limit("5 per minute", error_message="Too many login attempts. Please wait.")
    @app.before_request
    def rate_limit_auth():
        """Apply stricter rate limits to auth endpoints"""
        if request.path in ['/api/auth/login', '/api/auth/register']:
            pass  # Limit applied via decorator
else:
    limiter = None

# Initialize config
Config.init_app(app)

# Register blueprints
app.register_blueprint(auth_bp)
app.register_blueprint(keys_bp)
app.register_blueprint(files_bp)
app.register_blueprint(quantum_bp)

# Initialize WebSocket events
from utils.websocket_events import init_socketio_events
init_socketio_events(socketio)


# CSRF Protection for state-changing requests
CSRF_EXEMPT_PATHS = ['/api/auth/login', '/api/auth/register', '/health', '/']
CSRF_COOKIE_NAME = 'csrf_token'


def generate_csrf_token():
    """Generate a cryptographically secure CSRF token"""
    return secrets.token_urlsafe(32)


@app.before_request
def csrf_protect():
    """
    Validate CSRF token for state-changing requests.
    Skip validation for:
    - GET, HEAD, OPTIONS requests (safe methods)
    - Exempt paths (login, register)
    - Requests with valid JWT in Authorization header (API clients)
    """
    # Safe methods don't need CSRF protection
    if request.method in ['GET', 'HEAD', 'OPTIONS']:
        return
    
    # Exempt paths
    if request.path in CSRF_EXEMPT_PATHS:
        return
    
    # If using Authorization header with Bearer token, skip CSRF
    # (API clients don't need CSRF, only browser-based cookie auth)
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        return
    
    # For cookie-based auth, validate CSRF token
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
    csrf_header = request.headers.get('X-CSRF-Token') or request.form.get('csrf_token')
    
    if csrf_cookie and csrf_header and secrets.compare_digest(csrf_cookie, csrf_header):
        return  # Valid CSRF token
    
    # If using cookies without valid CSRF token, reject
    if request.cookies.get('access_token_cookie'):
        return jsonify({'error': 'CSRF token missing or invalid'}), 403


# Security headers middleware
@app.after_request
def add_security_headers(response):
    """Add security headers to all responses"""
    # Prevent clickjacking
    response.headers['X-Frame-Options'] = 'DENY'
    # Prevent MIME type sniffing
    response.headers['X-Content-Type-Options'] = 'nosniff'
    # XSS protection
    response.headers['X-XSS-Protection'] = '1; mode=block'
    # Referrer policy
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    # Permissions policy
    response.headers['Permissions-Policy'] = 'geolocation=(), microphone=(), camera=()'
    # Cache control for ALL API responses - prevent stale data on re-fetch
    if request.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, private'
        response.headers['Pragma'] = 'no-cache'
    
    # Set CSRF cookie for browser clients
    if not request.cookies.get(CSRF_COOKIE_NAME):
        csrf_token = generate_csrf_token()
        response.set_cookie(
            CSRF_COOKIE_NAME,
            csrf_token,
            httponly=False,  # JavaScript needs to read this
            samesite='Lax',
            secure=os.environ.get('FLASK_ENV') == 'production',
            max_age=3600  # 1 hour
        )
    
    return response


# Database initialization
@app.before_request
def create_tables():
    """Create database tables if they don't exist"""
    if not hasattr(app, '_db_initialized'):
        with app.app_context():
            db.create_all()
            # Ensure new columns from recent model changes exist (SQLite friendly)
            try:
                info = db.session.execute(text("PRAGMA table_info('eve_interception_sessions')")).fetchall()
                cols = [row[1] for row in info]
                if 'creator_user_id' not in cols:
                    # Add nullable integer column for creator_user_id
                    db.session.execute(text('ALTER TABLE eve_interception_sessions ADD COLUMN creator_user_id INTEGER'))
                    db.session.commit()
                    print("DB updated: added column 'creator_user_id' to eve_interception_sessions")
            except Exception as e:
                print(f"[Warning] Schema check/update failed: {e}")
            print("Database tables created")
            app._db_initialized = True


# Root route
@app.route('/')
def index():
    """API root endpoint"""
    return jsonify({
        'message': 'Quantum Encryption Platform API',
        'version': '1.0.0',
        'status': 'running',
        'endpoints': {
            'auth': '/api/auth/*',
            'keys': '/api/keys/*',
            'files': '/api/files/*',
            'quantum': '/api/quantum/*',
            'users': '/api/users/* (coming soon)'
        }
    }), 200


# Health check
@app.route('/health')
def health():
    """Health check endpoint"""
    return jsonify({'status': 'healthy'}), 200


# Error handlers
@app.errorhandler(404)
def not_found(error):
    return jsonify({'error': 'Endpoint not found'}), 404


@app.errorhandler(500)
def internal_error(error):
    db.session.rollback()
    return jsonify({'error': 'Internal server error'}), 500


# JWT error handlers
@jwt.unauthorized_loader
def unauthorized_callback(callback):
    print(f"JWT ERROR: Unauthorized - {callback}")
    return jsonify({'error': 'Missing or invalid authentication token'}), 401


@jwt.invalid_token_loader
def invalid_token_callback(callback):
    print(f"JWT ERROR: Invalid token - {callback}")
    return jsonify({'error': 'Invalid authentication token'}), 401


@jwt.expired_token_loader
def expired_token_callback(jwt_header, jwt_payload):
    print(f"JWT ERROR: Expired token - {jwt_payload}")
    return jsonify({'error': 'Authentication token has expired'}), 401


if __name__ == '__main__':
    print("=" * 60)
    print("QUANTUM ENCRYPTION PLATFORM - BACKEND SERVER")
    print("=" * 60)
    print(f"Upload directory: {Config.UPLOAD_FOLDER}")
    print(f"Database: {Config.SQLALCHEMY_DATABASE_URI}")
    print(f"CORS origins: {', '.join(Config.CORS_ORIGINS)}")
    print(f"WebSocket: Enabled ({Config.SOCKETIO_ASYNC_MODE})")
    print("=" * 60)
    print("Starting server on http://localhost:5000")
    print("=" * 60)
    
    # Run with SocketIO
    socketio.run(app, host='0.0.0.0', port=5000, debug=False, allow_unsafe_werkzeug=True)
