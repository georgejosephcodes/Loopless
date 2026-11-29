import { useState, useCallback } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useAuth, SignIn, SignUp } from '@clerk/react';
import { Compass } from 'lucide-react';
import Landing from './pages/Landing';
import Planner from './pages/Planner';
import Result from './pages/Result';
import SmartItinerary from './pages/SmartItinerary';
import MyTrips from './pages/MyTrips';
import SharedTrip from './pages/SharedTrip';
import ProtectedRoute from './components/ProtectedRoute';
import Splash from './components/Splash';
import AppBar from './components/AppBar';
import Logo from './components/Logo';
import './pages/Auth.css';

const CLERK_DARK_APPEARANCE = {
  variables: {
    colorPrimary: '#4D8BFF',
    colorBackground: '#121721',
    colorInputBackground: '#1A2130',
    colorText: '#F2F5F9',
    colorTextSecondary: '#B4BECE',
    colorNeutral: '#F2F5F9',
    borderRadius: '8px',
    fontFamily: 'inherit',
  },
  elements: {
    cardBox: {
      boxShadow: 'var(--shadow-lg)',
      border: '1px solid var(--border-strong)',
      borderRadius: '16px',
    },
    card: {
      backgroundColor: 'var(--surface)',
    },
  },
};

function AuthShell({ children }) {
  const { isSignedIn, isLoaded } = useAuth();
  const { state } = useLocation();
  if (isLoaded && isSignedIn) {
    return <Navigate to={state?.from || '/plan'} replace state={state?.resumeState} />;
  }

  return (
    <div className="auth-shell">
      <AppBar left={<Logo to="/" />} showAccount={false} />
      <main className="auth-main">
        <section className="auth-story">
          <span className="auth-kicker">
            <Compass size={14} strokeWidth={2} />
            Precision Route &amp; Itinerary Studio
          </span>
          <h1>Turn scattered stops into one shortest road circuit</h1>
          <p>
            Discover real places from a natural-language prompt, validate coordinates on the map,
            solve the exact shortest driving order, and generate a timed day-by-day schedule.
          </p>
          <div className="auth-spec-list">
            <div className="auth-spec">
              <strong>Real road matrices</strong>
              <span>OpenRouteService driving distances &amp; travel times</span>
            </div>
            <div className="auth-spec">
              <strong>Exact TSP solver</strong>
              <span>Round-trip loops &amp; fixed-endpoint one-way paths</span>
            </div>
            <div className="auth-spec">
              <strong>AI discovery</strong>
              <span>Category autofill &amp; 6-step natural-language planner</span>
            </div>
            <div className="auth-spec">
              <strong>Shareable timelines</strong>
              <span>Save trips and publish read-only links in one click</span>
            </div>
          </div>
        </section>
        <div className="auth-widget">{children}</div>
      </main>
    </div>
  );
}

function AppRoutes({ bucketList, setBucketList }) {
  const restoreStops = useCallback(
    (stops) => {
      if (!Array.isArray(stops) || stops.length === 0) return;
      setBucketList((prev) => {
        if (prev.length > 0) return prev;
        return stops.map((s) => ({
          name: s.name,
          lat: Number(s.lat),
          lng: Number(s.lng),
          description: s.description || s.reason,
          id: s.id || crypto.randomUUID(),
        }));
      });
    },
    [setBucketList]
  );

  return (
    <>
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 2600,
          style: {
            background: 'var(--surface)',
            color: 'var(--text)',
            border: '1px solid var(--border-strong)',
            borderRadius: '10px',
            padding: '10px 14px',
            fontWeight: 600,
            fontSize: '13px',
            boxShadow: 'var(--shadow-md)',
          },
          success: {
            iconTheme: {
              primary: '#2DD4BF',
              secondary: '#0B0E14',
            },
          },
          error: {
            iconTheme: {
              primary: '#F87171',
              secondary: '#0B0E14',
            },
          },
        }}
      />

      <Routes>
        <Route path="/" element={<Landing />} />

        <Route
          path="/sign-in/*"
          element={(
            <AuthShell>
              <SignIn
                routing="path"
                path="/sign-in"
                fallbackRedirectUrl="/plan"
                signUpFallbackRedirectUrl="/plan"
                appearance={CLERK_DARK_APPEARANCE}
              />
            </AuthShell>
          )}
        />
        <Route
          path="/sign-up/*"
          element={(
            <AuthShell>
              <SignUp
                routing="path"
                path="/sign-up"
                fallbackRedirectUrl="/plan"
                signInFallbackRedirectUrl="/plan"
                appearance={CLERK_DARK_APPEARANCE}
              />
            </AuthShell>
          )}
        />

        <Route path="/login" element={<Navigate to="/sign-in" replace />} />
        <Route path="/register" element={<Navigate to="/sign-up" replace />} />

        <Route
          path="/plan"
          element={
            <ProtectedRoute>
              <Planner bucketList={bucketList} setBucketList={setBucketList} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/result"
          element={
            <ProtectedRoute>
              <Result onRestoreStops={restoreStops} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/itinerary"
          element={
            <ProtectedRoute>
              <SmartItinerary />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trips"
          element={
            <ProtectedRoute>
              <MyTrips />
            </ProtectedRoute>
          }
        />

        <Route path="/shared/:token" element={<SharedTrip />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

function App() {
  const [bucketList, setBucketList] = useState([]);

  return (
    <Router>
      <AppRoutes bucketList={bucketList} setBucketList={setBucketList} />
    </Router>
  );
}

export default App;
