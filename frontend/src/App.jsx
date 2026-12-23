import { Component, useState, useCallback, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import {
  ClerkProvider,
  useAuth,
  SignIn,
  SignUp,
  AuthenticateWithRedirectCallback,
} from '@clerk/react';
import { Compass } from 'lucide-react';
import Landing from './pages/Landing';
import Planner from './pages/Planner';
import Result from './pages/Result';
import SmartItinerary from './pages/SmartItinerary';
import MyTrips from './pages/MyTrips';
import SharedTrip from './pages/SharedTrip';
import System from './pages/System';
import Engineering from './pages/Engineering';
import ProtectedRoute from './components/ProtectedRoute';
import Splash from './components/Splash';
import AppBar from './components/AppBar';
import Logo from './components/Logo';
import { peekAuthReturnTo, consumeAuthReturnTo } from './lib/authRedirect';
import './pages/Auth.css';

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!PUBLISHABLE_KEY) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env');
}

const CLERK_DARK_APPEARANCE = {
  variables: {
    colorPrimary: '#00FF85',
    colorTextOnPrimaryBackground: '#0D0D0D',
    colorBackground: '#141416',
    colorInputBackground: '#1B1B1E',
    colorText: '#FFFFFF',
    colorTextSecondary: '#B8B8C2',
    colorNeutral: '#FFFFFF',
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
    formButtonPrimary: {
      backgroundColor: '#00FF85',
      color: '#0D0D0D',
    },
  },
};

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('App render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="page-center-state" style={{ minHeight: '100dvh', background: 'var(--bg)' }}>
          <div style={{ textAlign: 'center', maxWidth: 400, padding: 24 }}>
            <h1 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>
              Something went wrong
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Please reload the page to continue.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.replace('/')}
            >
              Return home
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ClerkProviderWithRoutes({ children }) {
  const navigate = useNavigate();
  const routerPush = useCallback((to) => navigate(to), [navigate]);
  const routerReplace = useCallback((to) => navigate(to, { replace: true }), [navigate]);

  return (
    <ClerkProvider
      publishableKey={PUBLISHABLE_KEY}
      routerPush={routerPush}
      routerReplace={routerReplace}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/plan"
      signUpFallbackRedirectUrl="/plan"
    >
      {children}
    </ClerkProvider>
  );
}

function SSOCallback() {
  const { isLoaded, isSignedIn } = useAuth();
  const navigate = useNavigate();
  const returnTarget = peekAuthReturnTo() || '/plan';

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return undefined;
    const timer = window.setTimeout(() => {
      const target = consumeAuthReturnTo() || '/plan';
      navigate(target, { replace: true });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isLoaded, isSignedIn, navigate]);

  return (
    <>
      <Splash />
      <AuthenticateWithRedirectCallback
        signInFallbackRedirectUrl={returnTarget}
        signUpFallbackRedirectUrl={returnTarget}
      />
    </>
  );
}

function AuthShell({ children }) {
  const { isSignedIn, isLoaded } = useAuth();
  const { state, pathname, hash } = useLocation();
  const navigate = useNavigate();
  const isSsoCallback = pathname.includes('sso-callback') || hash.includes('sso-callback');
  const returnTarget = state?.from || peekAuthReturnTo() || '/plan';

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return undefined;
    if (!isSsoCallback) {
      consumeAuthReturnTo();
      return undefined;
    }
    // Safety fallback if Clerk finishes SSO callback without triggering navigation.
    const timer = window.setTimeout(() => {
      const target = state?.from || consumeAuthReturnTo() || '/plan';
      navigate(target, { replace: true, state: state?.resumeState });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isLoaded, isSignedIn, isSsoCallback, navigate, state]);

  if (isLoaded && isSignedIn && !isSsoCallback) {
    return <Navigate to={returnTarget} replace state={state?.resumeState} />;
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

function AppRoutes({ bucketList, setBucketList, activeTrip, setActiveTrip }) {
  const { state } = useLocation();
  const authReturnTarget = state?.from || peekAuthReturnTo() || '/plan';

  const restoreStops = useCallback(
    (stops, tripMeta) => {
      if (tripMeta?.id) {
        setActiveTrip(tripMeta);
      }
      if (!Array.isArray(stops) || stops.length === 0) return;
      setBucketList((prev) => {
        if (prev.length > 0 && !tripMeta?.id) return prev;
        return stops.map((s) => ({
          name: s.name,
          lat: Number(s.lat),
          lng: Number(s.lng),
          description: s.description || s.reason,
          id: s.id || crypto.randomUUID(),
        }));
      });
    },
    [setBucketList, setActiveTrip]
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
              primary: '#00FF85',
              secondary: '#0D0D0D',
            },
          },
          error: {
            iconTheme: {
              primary: '#FF0099',
              secondary: '#FFFFFF',
            },
          },
        }}
      />

      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/system" element={<System />} />
        <Route path="/engineering" element={<Engineering />} />

        <Route
          path="/sign-in/*"
          element={(
            <AuthShell>
              <SignIn
                routing="path"
                path="/sign-in"
                signUpUrl="/sign-up"
                fallbackRedirectUrl={authReturnTarget}
                signUpFallbackRedirectUrl={authReturnTarget}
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
                signInUrl="/sign-in"
                fallbackRedirectUrl={authReturnTarget}
                signInFallbackRedirectUrl={authReturnTarget}
                appearance={CLERK_DARK_APPEARANCE}
              />
            </AuthShell>
          )}
        />
        <Route path="/sso-callback" element={<SSOCallback />} />

        <Route path="/login" element={<Navigate to="/sign-in" replace />} />
        <Route path="/register" element={<Navigate to="/sign-up" replace />} />

        <Route
          path="/plan"
          element={
            <ProtectedRoute>
              <Planner
                bucketList={bucketList}
                setBucketList={setBucketList}
                activeTrip={activeTrip}
                setActiveTrip={setActiveTrip}
              />
            </ProtectedRoute>
          }
        />
        <Route
          path="/result"
          element={
            <ProtectedRoute>
              <Result onRestoreStops={restoreStops} onTripSaved={setActiveTrip} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/itinerary"
          element={
            <ProtectedRoute>
              <SmartItinerary onTripSaved={setActiveTrip} />
            </ProtectedRoute>
          }
        />
        <Route
          path="/trips"
          element={
            <ProtectedRoute>
              <MyTrips onTripSync={setActiveTrip} />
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
  const [activeTrip, setActiveTrip] = useState({ id: null, title: null, isShared: false });

  return (
    <Router>
      <ClerkProviderWithRoutes>
        <AppErrorBoundary>
          <AppRoutes
            bucketList={bucketList}
            setBucketList={setBucketList}
            activeTrip={activeTrip}
            setActiveTrip={setActiveTrip}
          />
        </AppErrorBoundary>
      </ClerkProviderWithRoutes>
    </Router>
  );
}

export default App;
