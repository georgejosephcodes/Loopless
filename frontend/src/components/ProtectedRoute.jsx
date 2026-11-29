import { useAuth } from '@clerk/react';
import { Navigate, useLocation } from 'react-router-dom';
import Splash from './Splash';

const ProtectedRoute = ({ children }) => {
  const { isSignedIn, isLoaded } = useAuth();
  const location = useLocation();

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
