import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, LogOut, Map as MapIcon, Compass, Shuffle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useClerk, useUser } from '@clerk/react';
import AvatarArt from './AvatarArt';
import { saveAuthReturnTo } from '../lib/authRedirect';

const randomSeed = () => Math.floor(Math.random() * 100000);

const AuthMenu = () => {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  // In-memory only (non-persistent): generates a fresh custom avatar each session and lets the user shuffle.
  const [avatarSeed, setAvatarSeed] = useState(randomSeed);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!isLoaded) return null;

  if (!isSignedIn || !user) {
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => {
          const returnPath = `${location.pathname}${location.search || ''}`;
          saveAuthReturnTo(returnPath);
          navigate('/sign-in', { state: { from: returnPath, resumeState: location.state } });
        }}
      >
        <LogIn size={15} strokeWidth={1.75} />
        <span>Log in</span>
      </button>
    );
  }

  const email = user.primaryEmailAddress?.emailAddress || '';
  const displayName = user.fullName || user.firstName || user.username || email || 'Account';

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        type="button"
        className="avatar"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        title={displayName}
      >
        <AvatarArt seed={avatarSeed} size={34} />
      </button>

      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <div className="menu-head-row">
              <div className="menu-head-avatar">
                <AvatarArt seed={avatarSeed} size={36} />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <strong className="truncate">{displayName}</strong>
                {email && <span className="truncate">{email}</span>}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => setAvatarSeed(randomSeed())}
          >
            <Shuffle size={15} strokeWidth={1.75} />
            <span>New avatar</span>
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate('/plan');
            }}
          >
            <Compass size={15} strokeWidth={1.75} />
            <span>Route Studio</span>
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate('/trips');
            }}
          >
            <MapIcon size={15} strokeWidth={1.75} />
            <span>Saved Trips</span>
          </button>
          <button
            type="button"
            className="menu-item"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              try {
                await signOut({ redirectUrl: '/sign-in' });
                toast.success('Signed out');
              } catch {
                toast.error('Could not sign out. Try again.');
              }
            }}
          >
            <LogOut size={15} strokeWidth={1.75} />
            <span>Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default AuthMenu;
