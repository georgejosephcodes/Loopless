import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  MessageSquare,
  X,
  Users,
  Send,
  ShieldCheck,
  UserMinus,
  Ban,
  RotateCcw,
  Trash2,
  Link2Off,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '@clerk/react';
import Modal from './Modal';
import { useTripChat } from '../hooks/useTripChat';
import { saveAuthReturnTo } from '../lib/authRedirect';
import './TripChat.css';

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function TripChatInner({
  tripId,
  shareToken,
  isShared = false,
  hasRadius = false,
  onRevokeShare,
  onTripUpdated,
  onShareRevoked,
}) {
  const { isLoaded, isSignedIn } = useAuth();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmEndShare, setConfirmEndShare] = useState(false);
  const [deleteChatOnEnd, setDeleteChatOnEnd] = useState(false);
  const [endingShare, setEndingShare] = useState(false);

  const feedEndRef = useRef(null);

  const chat = useTripChat({
    tripId,
    shareToken,
    isOpen,
    onTripUpdated,
    onShareRevoked,
  });

  useEffect(() => {
    if (isOpen) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      feedEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [isOpen, chat.messages.length]);

  const toggleOpen = () => {
    const next = !isOpen;
    setIsOpen(next);
    if (next) chat.markRead();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (chat.sendMessage(draft)) {
      setDraft('');
    }
  };

  const handleConfirmEndShare = async () => {
    if (!onRevokeShare) return;
    setEndingShare(true);
    try {
      await onRevokeShare(deleteChatOnEnd);
      setConfirmEndShare(false);
      setDeleteChatOnEnd(false);
    } finally {
      setEndingShare(false);
    }
  };

  const isAdmin = chat.role === 'admin';
  const onlineCount = chat.participants.length;
  const isBlocked =
    chat.status === 'banned' ||
    chat.status === 'kicked' ||
    chat.status === 'revoked' ||
    chat.status === 'error';

  return (
    <>
      <button
        type="button"
        className={`trip-chat-fab${isOpen ? ' is-open' : ''}${hasRadius ? ' has-radius' : ''}`}
        onClick={toggleOpen}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close trip chat' : 'Open trip chat'}
      >
        <MessageSquare size={16} strokeWidth={1.85} />
        <span>Chat</span>
        {chat.status === 'connected' && (
          <span className="trip-chat-fab-count num" title={`${onlineCount} online`}>
            {onlineCount}
          </span>
        )}
        {chat.unreadCount > 0 && (
          <span className="trip-chat-fab-unread num">{chat.unreadCount}</span>
        )}
      </button>

      {isOpen && (
        <aside className="trip-chat-drawer" aria-label="Trip chat">
          <div className="trip-chat-head">
            <div className="trip-chat-title-wrap">
              <span
                className={`trip-chat-dot is-${chat.status}`}
                title={`Status: ${chat.status}`}
                aria-hidden="true"
              />
              <h2 className="trip-chat-title">Trip chat</h2>
              {chat.role && (
                <span className={`badge ${isAdmin ? 'badge-teal' : 'badge-sky'}`}>
                  {isAdmin ? (
                    <>
                      <ShieldCheck size={11} strokeWidth={2} /> Admin
                    </>
                  ) : (
                    'Read-only'
                  )}
                </span>
              )}
            </div>

            <div className="trip-chat-head-actions">
              {chat.canConnect && !isBlocked && (
                <button
                  type="button"
                  className={`icon-btn icon-btn-sm${showMembers ? ' is-active' : ''}`}
                  onClick={() => setShowMembers((v) => !v)}
                  title="Participants & moderation"
                  aria-label="Toggle participants list"
                  aria-pressed={showMembers}
                >
                  <Users size={15} strokeWidth={1.8} />
                </button>
              )}
              {isAdmin && chat.messages.length > 0 && (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={() => setConfirmClear(true)}
                  title="Clear chat history"
                  aria-label="Clear chat history"
                >
                  <Trash2 size={15} strokeWidth={1.8} />
                </button>
              )}
              {isAdmin && isShared && onRevokeShare && (
                <button
                  type="button"
                  className="icon-btn icon-btn-sm trip-chat-end-btn"
                  onClick={() => setConfirmEndShare(true)}
                  title="End sharing session"
                  aria-label="End sharing session"
                >
                  <Link2Off size={15} strokeWidth={1.8} />
                </button>
              )}
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
              >
                <X size={16} strokeWidth={1.8} />
              </button>
            </div>
          </div>

          {!isLoaded && (
            <div className="trip-chat-empty">
              <div className="spinner" />
            </div>
          )}

          {isLoaded && !isSignedIn && (
            <div className="trip-chat-empty">
              <div className="trip-chat-empty-icon">
                <Lock size={20} strokeWidth={1.75} />
              </div>
              <h3>Signed-in users only</h3>
              <p>
                Sign in with your account to join this trip&apos;s live chat room. Guest access is disabled.
              </p>
              <Link
                to="/sign-in"
                state={{ from: `${location.pathname}${location.search || ''}` }}
                onClick={() => saveAuthReturnTo(`${location.pathname}${location.search || ''}`)}
                className="btn btn-primary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                Sign in to chat
              </Link>
            </div>
          )}

          {isLoaded && isSignedIn && !tripId && !shareToken && (
            <div className="trip-chat-empty">
              <div className="trip-chat-empty-icon">
                <MessageSquare size={20} strokeWidth={1.75} />
              </div>
              <h3>Save trip to start chat</h3>
              <p>
                Click Save or Share in the top bar to open a live chat room and invite friends — then add or remove stops together.
              </p>
            </div>
          )}

          {chat.canConnect && (
            <>
              {!isBlocked && (
                <div className="trip-chat-notice" role="note">
                  <ShieldAlert size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>Messages aren&apos;t end-to-end encrypted. Don&apos;t share sensitive info.</span>
                </div>
              )}

              {showMembers && !isBlocked && (
                <div className="trip-chat-members">
                  <div className="trip-chat-members-head">
                    <span>In this room ({onlineCount})</span>
                    {isAdmin && (
                      <span className="trip-chat-members-hint">Kick or ban members</span>
                    )}
                  </div>
                  {chat.participants.length === 0 ? (
                    <p className="trip-chat-members-empty">No active members right now.</p>
                  ) : (
                    <ul className="trip-chat-members-list">
                      {chat.participants.map((p) => {
                        const isSelf = p.userId === chat.selfUserId;
                        const memberIsAdmin = p.role === 'admin';
                        return (
                          <li key={p.userId} className="trip-chat-member">
                            <span className="trip-chat-member-info">
                              <span className="trip-chat-avatar" aria-hidden="true">
                                {(p.name || 'U').slice(0, 1).toUpperCase()}
                              </span>
                              <span className="truncate">
                                {p.name}
                                {isSelf ? ' (you)' : ''}
                              </span>
                              {memberIsAdmin && <span className="badge badge-teal">Admin</span>}
                            </span>

                            {isAdmin && !memberIsAdmin && !isSelf && (
                              <span className="trip-chat-mod-actions">
                                <button
                                  type="button"
                                  className="icon-btn icon-btn-sm"
                                  onClick={() => chat.kickUser(p.userId)}
                                  title={`Remove ${p.name} from room`}
                                  aria-label={`Kick ${p.name}`}
                                >
                                  <UserMinus size={14} strokeWidth={1.8} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn icon-btn-sm trip-chat-ban-btn"
                                  onClick={() => chat.banUser(p.userId)}
                                  title={`Ban ${p.name} from this room`}
                                  aria-label={`Ban ${p.name}`}
                                >
                                  <Ban size={14} strokeWidth={1.8} />
                                </button>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {isAdmin && chat.bannedUsers.length > 0 && (
                    <div className="trip-chat-banned-wrap">
                      <div className="trip-chat-members-head">
                        <span>Banned ({chat.bannedUsers.length})</span>
                      </div>
                      <ul className="trip-chat-members-list">
                        {chat.bannedUsers.map((b) => (
                          <li key={b.userId} className="trip-chat-member">
                            <span className="trip-chat-member-info">
                              <span className="truncate" style={{ color: 'var(--muted)' }}>
                                {b.name}
                              </span>
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => chat.unbanUser(b.userId)}
                              title={`Unban ${b.name}`}
                            >
                              <RotateCcw size={13} strokeWidth={1.8} />
                              Unban
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {chat.error && (
                <div
                  role="alert"
                  className={`trip-chat-banner ${
                    chat.status === 'banned' || chat.status === 'error'
                      ? 'is-danger'
                      : 'is-warn'
                  }`}
                >
                  <span>{chat.error}</span>
                  {(chat.status === 'kicked' || chat.status === 'error') && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={chat.rejoin}
                    >
                      <RefreshCw size={12} strokeWidth={2} />
                      {chat.status === 'kicked' ? 'Rejoin' : 'Try again'}
                    </button>
                  )}
                </div>
              )}

              {!isBlocked && (
                <div className="trip-chat-feed" role="log" aria-label="Messages">
                  {chat.status === 'connecting' && chat.messages.length === 0 ? (
                    <div className="trip-chat-feed-empty">
                      <span className="spinner" /> Connecting to room…
                    </div>
                  ) : chat.messages.length === 0 ? (
                    <div className="trip-chat-feed-empty">
                      No messages yet. Start planning with text messages.
                    </div>
                  ) : (
                    chat.messages.map((m) => {
                      if (m.type === 'system') {
                        return (
                          <div key={m.id} className="trip-chat-sys">
                            {m.text}
                          </div>
                        );
                      }
                      const mine = chat.selfUserId && m.senderId === chat.selfUserId;
                      return (
                        <div key={m.id} className={`trip-chat-msg${mine ? ' is-mine' : ''}`}>
                          <div className="trip-chat-msg-meta">
                            <span className="trip-chat-msg-sender">{mine ? 'You' : m.senderName}</span>
                            {m.senderRole === 'admin' && (
                              <span className="trip-chat-admin-tag">Admin</span>
                            )}
                            <span className="trip-chat-msg-time num">{formatTime(m.createdAt)}</span>
                          </div>
                          <div className="trip-chat-msg-bubble">{m.text}</div>
                        </div>
                      );
                    })
                  )}
                  <div ref={feedEndRef} />
                </div>
              )}

              {!isBlocked && (
                <form className="trip-chat-composer" onSubmit={handleSubmit}>
                  <input
                    type="text"
                    className="input trip-chat-input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={
                      chat.status === 'connected'
                        ? 'Send a text message…'
                        : 'Chat unavailable…'
                    }
                    maxLength={1000}
                    disabled={chat.status !== 'connected'}
                    aria-label="Text message"
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm trip-chat-send"
                    disabled={chat.status !== 'connected' || !draft.trim()}
                    aria-label="Send message"
                  >
                    <Send size={14} strokeWidth={2} />
                  </button>
                </form>
              )}
            </>
          )}
        </aside>
      )}

      {confirmClear && (
        <Modal
          title="Clear chat history?"
          description="All messages in this trip room will be permanently deleted for everyone."
          onClose={() => setConfirmClear(false)}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  chat.clearChat();
                  setConfirmClear(false);
                }}
              >
                Delete all messages
              </button>
            </>
          )}
        />
      )}

      {confirmEndShare && (
        <Modal
          title="Turn off sharing?"
          description="The public link will stop working and all viewers will be disconnected from chat."
          onClose={() => setConfirmEndShare(false)}
          busy={endingShare}
          actions={(
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmEndShare(false)}
                disabled={endingShare}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmEndShare}
                disabled={endingShare}
              >
                {endingShare && <span className="spinner" />}
                Turn off sharing
              </button>
            </>
          )}
        >
          <label className="trip-chat-checkbox">
            <input
              type="checkbox"
              checked={deleteChatOnEnd}
              onChange={(e) => setDeleteChatOnEnd(e.target.checked)}
              disabled={endingShare}
            />
            <span>Also delete chat history for this trip</span>
          </label>
        </Modal>
      )}
    </>
  );
}

const TripChat = (props) => {
  const { isSignedIn } = useAuth();
  const roomKey = `${props.tripId || ''}:${props.shareToken || ''}:${Boolean(isSignedIn)}`;
  return <TripChatInner key={roomKey} {...props} />;
};

export default TripChat;

