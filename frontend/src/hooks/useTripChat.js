import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '@clerk/react';

const SOCKET_URL = import.meta.env.VITE_API_URL || window.location.origin;

/**
 * Manages a Socket.io connection to a trip's chat room using Clerk JWT auth.
 * No guest connections are permitted.
 */
export function useTripChat({ tripId, shareToken, isOpen, onTripUpdated, onShareRevoked }) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const canConnect = Boolean(isLoaded && isSignedIn && (tripId || shareToken));

  const [status, setStatus] = useState('idle');
  const effectiveStatus = canConnect && status === 'idle' ? 'connecting' : status;
  const [role, setRole] = useState(null);
  const [selfUserId, setSelfUserId] = useState(null);
  const [activeTripId, setActiveTripId] = useState(tripId || null);
  const [messages, setMessages] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [bannedUsers, setBannedUsers] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [error, setError] = useState('');

  const socketRef = useRef(null);
  const isOpenRef = useRef(isOpen);
  const statusRef = useRef(status);
  const selfUserIdRef = useRef(selfUserId);
  const callbacksRef = useRef({ onTripUpdated, onShareRevoked });

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    statusRef.current = effectiveStatus;
  }, [effectiveStatus]);

  useEffect(() => {
    selfUserIdRef.current = selfUserId;
  }, [selfUserId]);

  useEffect(() => {
    callbacksRef.current = { onTripUpdated, onShareRevoked };
  }, [onTripUpdated, onShareRevoked]);

  useEffect(() => {
    if (!canConnect) return undefined;

    const socket = io(SOCKET_URL, {
      auth: (cb) => {
        getToken()
          .then((token) => cb({ token: token || '' }))
          .catch(() => cb({ token: '' }));
      },
      autoConnect: false,
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    const emitJoin = () => {
      socket.emit('join-room', tripId ? { tripId } : { shareToken });
    };

    socket.on('connect', () => {
      if (
        statusRef.current === 'kicked' ||
        statusRef.current === 'banned' ||
        statusRef.current === 'revoked'
      ) {
        return;
      }
      setError('');
      emitJoin();
    });

    socket.on('disconnect', () => {
      if (statusRef.current === 'connected') {
        setStatus('connecting');
      }
    });

    socket.on('connect_error', (err) => {
      if (err?.message === 'AUTH_REQUIRED' || err?.message === 'AUTH_INVALID') {
        setStatus('error');
        setError('Sign in required to join trip chat.');
      } else {
        setStatus('error');
        setError('Unable to connect to live chat.');
      }
    });

    socket.on('room-joined', (data) => {
      setStatus('connected');
      setError('');
      setRole(data.role);
      setSelfUserId(data.selfUserId || null);
      setActiveTripId(data.tripId);
      setParticipants(Array.isArray(data.participants) ? data.participants : []);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setBannedUsers(Array.isArray(data.bannedUsers) ? data.bannedUsers : []);
    });

    socket.on('participants-updated', (data) => {
      setParticipants(Array.isArray(data?.participants) ? data.participants : []);
    });

    socket.on('new-message', (msg) => {
      if (!msg) return;
      setMessages((prev) => [...prev, msg]);
      if (!isOpenRef.current && msg.senderId && msg.senderId !== selfUserIdRef.current) {
        setUnreadCount((c) => c + 1);
      }
    });

    socket.on('chat-cleared', () => {
      setMessages([]);
    });

    socket.on('banned-users-updated', (data) => {
      setBannedUsers(Array.isArray(data?.bannedUsers) ? data.bannedUsers : []);
    });

    socket.on('room-kicked', (data) => {
      setStatus('kicked');
      setParticipants([]);
      setError(data?.message || 'You were removed from this room by the admin.');
      socket.disconnect();
    });

    socket.on('room-banned', (data) => {
      setStatus('banned');
      setParticipants([]);
      setError(data?.message || 'You have been banned from this trip chat room.');
      socket.disconnect();
    });

    socket.on('room-error', (data) => {
      const code = data?.code;
      const msg = data?.message || 'Chat error.';
      if (code === 'BANNED') {
        setStatus('banned');
        setParticipants([]);
        socket.disconnect();
      } else if (code === 'NOT_FOUND' || code === 'FORBIDDEN') {
        setStatus('error');
      }
      setError(msg);
    });

    socket.on('trip:updated', (payload) => {
      callbacksRef.current.onTripUpdated?.(payload);
    });

    socket.on('share:revoked', (payload) => {
      setStatus('revoked');
      setParticipants([]);
      setError('Sharing was turned off by the trip owner.');
      socket.disconnect();
      callbacksRef.current.onShareRevoked?.(payload);
    });

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [canConnect, tripId, shareToken, getToken]);

  const markRead = useCallback(() => {
    setUnreadCount(0);
  }, []);

  const sendMessage = useCallback(
    (rawText) => {
      const text = typeof rawText === 'string' ? rawText.trim() : '';
      if (!text || text.length > 1000 || !activeTripId || status !== 'connected') return false;
      setError('');
      socketRef.current?.emit('send-message', { tripId: activeTripId, text });
      return true;
    },
    [activeTripId, status]
  );

  const kickUser = useCallback(
    (targetUserId) => {
      if (!activeTripId || role !== 'admin') return;
      socketRef.current?.emit('kick-user', { tripId: activeTripId, targetUserId });
    },
    [activeTripId, role]
  );

  const banUser = useCallback(
    (targetUserId) => {
      if (!activeTripId || role !== 'admin') return;
      socketRef.current?.emit('ban-user', { tripId: activeTripId, targetUserId });
    },
    [activeTripId, role]
  );

  const unbanUser = useCallback(
    (targetUserId) => {
      if (!activeTripId || role !== 'admin') return;
      socketRef.current?.emit('unban-user', { tripId: activeTripId, targetUserId });
    },
    [activeTripId, role]
  );

  const clearChat = useCallback(() => {
    if (!activeTripId || role !== 'admin') return;
    socketRef.current?.emit('clear-chat', { tripId: activeTripId });
  }, [activeTripId, role]);

  const rejoin = useCallback(() => {
    if (!socketRef.current || status === 'banned' || status === 'revoked') return;
    statusRef.current = 'connecting';
    setStatus('connecting');
    setError('');
    if (!socketRef.current.connected) {
      socketRef.current.connect();
    } else {
      socketRef.current.emit('join-room', tripId ? { tripId } : { shareToken });
    }
  }, [status, tripId, shareToken]);

  return {
    canConnect,
    status: effectiveStatus,
    role,
    selfUserId,
    activeTripId,
    messages,
    participants,
    bannedUsers,
    unreadCount,
    error,
    sendMessage,
    kickUser,
    banUser,
    unbanUser,
    clearChat,
    rejoin,
    markRead,
  };
}

