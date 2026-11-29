import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuth, SignIn, SignUp, RedirectToSignIn } from '@clerk/react';
import Planner from './pages/Planner';
import Result from './pages/Result';
import SmartItinerary from './pages/SmartItinerary';
import MyTrips from './pages/MyTrips';
import SharedTrip from './pages/SharedTrip';
import ProtectedRoute from './components/ProtectedRoute';
import Splash from './components/Splash';
import { ThemeProvider } from './ThemeContext';
import { useState } from 'react';

// "/" → redirect signed-in users to /plan, show sign-in for guests
function RootEntry() {
  const { isSignedIn, isLoaded } = useAuth();
  const { state } = useLocation();
  if (!isLoaded) return <Splash />;
  if (isSignedIn) return <Navigate to={state?.from || '/plan'} replace state={state?.resumeState} />;
  return <RedirectToSignIn />;
}

// Shared Clerk appearance config — dark theme matching our design tokens
const clerkAppearance = {
  variables: {
    colorPrimary: '#7C3AED',
    colorBackground: '#16171A',
    colorInputBackground: '#1E2026',
    colorText: '#E5E7EB',
    colorTextSecondary: '#6B7280',
    colorBorder: '#2A2C32',
    borderRadius: '12px',
    fontFamily: 'inherit',
  },
  elements: {
    card: 'shadow-2xl border border-[#2A2C32]',
    formButtonPrimary: 'bg-violet-600 hover:bg-violet-700',
    socialButtonsIconButton: 'border border-[#2A2C32] bg-[#1E2026]',
  },
};

function App() {
  const [bucketList, setBucketList] = useState([]);

  return (
    <ThemeProvider>
      <Router>
        <Toaster
          position="top-center"
          toastOptions={{
            duration: 2400,
            style: {
              background: 'var(--surface)',
              color: 'var(--text)',
              border: '1px solid var(--border)',
              borderRadius: '14px',
              padding: '12px 16px',
              fontWeight: 600,
              fontSize: '13.5px',
              boxShadow: 'var(--shadow-lg)',
            },
            success: { iconTheme: { primary: '#10b981', secondary: '#fff' } },
            error: { iconTheme: { primary: '#ef4444', secondary: '#fff' } },
          }}
        />

        <Routes>
          <Route path="/" element={<RootEntry />} />

          {/* Clerk-hosted auth UI with our dark theme */}
          <Route
            path="/sign-in/*"
            element={
              <div className="flex items-center justify-center min-h-screen bg-[#16171A]">
                <SignIn routing="path" path="/sign-in" appearance={clerkAppearance} />
              </div>
            }
          />
          <Route
            path="/sign-up/*"
            element={
              <div className="flex items-center justify-center min-h-screen bg-[#16171A]">
                <SignUp routing="path" path="/sign-up" appearance={clerkAppearance} />
              </div>
            }
          />

          {/* Legacy redirects */}
          <Route path="/login" element={<Navigate to="/sign-in" replace />} />
          <Route path="/register" element={<Navigate to="/sign-up" replace />} />

          {/* Protected routes */}
          <Route
            path="/plan"
            element={
              <ProtectedRoute>
                <Planner bucketList={bucketList} setBucketList={setBucketList} />
              </ProtectedRoute>
            }
          />
          <Route path="/result"    element={<ProtectedRoute><Result /></ProtectedRoute>} />
          <Route path="/itinerary" element={<ProtectedRoute><SmartItinerary /></ProtectedRoute>} />
          <Route path="/trips"     element={<ProtectedRoute><MyTrips /></ProtectedRoute>} />

          {/* Public */}
          <Route path="/shared/:token" element={<SharedTrip />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </ThemeProvider>
  );
}

export default App;
