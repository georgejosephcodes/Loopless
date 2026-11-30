const STORAGE_KEY = 'loopless:authReturnTo';

function isSafeAppPath(path) {
  if (typeof path !== 'string') return false;
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  return (
    !path.startsWith('/sign-in') &&
    !path.startsWith('/sign-up') &&
    !path.startsWith('/sso-callback') &&
    !path.startsWith('/login') &&
    !path.startsWith('/register')
  );
}

export function saveAuthReturnTo(path) {
  if (!isSafeAppPath(path)) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, path);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function peekAuthReturnTo() {
  try {
    const val = sessionStorage.getItem(STORAGE_KEY);
    return isSafeAppPath(val) ? val : null;
  } catch {
    return null;
  }
}

export function consumeAuthReturnTo() {
  const val = peekAuthReturnTo();
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  return val;
}

