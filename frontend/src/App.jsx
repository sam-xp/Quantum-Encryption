// App.jsx
// Main application component with routing

import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './components/Auth/Login';
import Register from './components/Auth/Register';
import Dashboard from './components/Dashboard/Dashboard';
import KeysList from './components/Keys/KeysList';
import QuantumLab from './components/Lab/QuantumLab';
import QuantumIntegrity from './components/Lab/QuantumIntegrity';
import MyFiles from './components/Files/MyFiles';
import SharedFiles from './components/Files/SharedFiles';
import ManualDecrypt from './components/Files/ManualDecrypt';
import { DemoLauncher, AlicePage, BobPage, EvePage } from './components/Lab/QuantumDemo';
import ErrorBoundary from './components/ErrorBoundary';

// Protected Route Component
function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return isAuthenticated ? children : <Navigate to="/login" />;
}

// Public Route (redirect to dashboard if already logged in)
function PublicRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return isAuthenticated ? <Navigate to="/dashboard" /> : children;
}

function App() {
  return (
    <Router>
      <ErrorBoundary>
        <AuthProvider>
          <Routes>
          {/* Public Routes */}
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicRoute>
                <Register />
              </PublicRoute>
            }
          />

          {/* Protected Routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keys"
            element={
              <ProtectedRoute>
                <KeysList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/lab"
            element={
              <ProtectedRoute>
                <QuantumLab />
              </ProtectedRoute>
            }
          />
          <Route
            path="/integrity"
            element={
              <ProtectedRoute>
                <QuantumIntegrity />
              </ProtectedRoute>
            }
          />
          <Route
            path="/files"
            element={
              <ProtectedRoute>
                <MyFiles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/shared"
            element={
              <ProtectedRoute>
                <SharedFiles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/decrypt"
            element={
              <ProtectedRoute>
                <ManualDecrypt />
              </ProtectedRoute>
            }
          />
          
          {/* Quantum Demo Routes */}
          <Route
            path="/quantum-demo"
            element={
              <ProtectedRoute>
                <DemoLauncher />
              </ProtectedRoute>
            }
          />
          <Route
            path="/quantum-demo/alice"
            element={
              <ProtectedRoute>
                <AlicePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/quantum-demo/bob"
            element={
              <ProtectedRoute>
                <BobPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/quantum-demo/eve"
            element={
              <ProtectedRoute>
                <EvePage />
              </ProtectedRoute>
            }
          />

          {/* Default Route */}
          <Route path="/" element={<Navigate to="/dashboard" />} />
          <Route path="*" element={<Navigate to="/dashboard" />} />
        </Routes>
        </AuthProvider>
      </ErrorBoundary>
    </Router>
  );
}

export default App;

