import { useEffect } from 'react';
import { useAuth } from '@clerk/react';
import { Navigate, useLocation } from 'react-router-dom';
import Splash from './Splash';
import { saveAuthReturnTo } from '../lib/authRedirect';

const ProtectedRoute = ({ children }) => {
  const { isSignedIn, isLoaded } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (isLoaded && !isSignedIn) {
      saveAuthReturnTo(`${location.pathname}${location.search || ''}`);
    }
  }, [isLoaded, isSignedIn, location.pathname, location.search]);

  // Local preview only: DEV is false in production builds, so this cannot ship.
  if (import.meta.env.DEV && import.meta.env.VITE_SKIP_AUTH === 'true') return children;
  if (!isLoaded) return <Splash />;
  if (!isSignedIn) {
    return (
      <Navigate
        to="/sign-in"
        replace
        state={{ from: location.pathname, resumeState: location.state }}
      />
    );
  }
  return children;
};

export default ProtectedRoute;
