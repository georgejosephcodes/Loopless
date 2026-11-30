import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, Share2, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '@clerk/react';
import Modal from './Modal';
import { useApi, errorMessage } from '../lib/api';

/**
 * Save / Share controls for Route & Itinerary screens.
 */
const SaveShareButtons = ({ getSnapshot, tripId, defaultTitle, onSaved, onShared }) => {
  const { isSignedIn } = useAuth();
  const api = useApi();
  const navigate = useNavigate();
  const location = useLocation();

  const [modal, setModal] = useState(null); // null | 'save' | 'share'
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const requireLogin = () => {
    if (isSignedIn) return true;
    toast('Sign in to save and share trips');
    navigate('/sign-in', { state: { from: location.pathname, resumeState: location.state } });
    return false;
  };

  const persist = async (newTitle) => {
    const snapshot = getSnapshot();
    const { data } = tripId
      ? await api.put(`/api/trips/${tripId}`, { snapshot })
      : await api.post('/api/trips', { title: newTitle, snapshot });
    onSaved({ id: data.id, title: data.title, isShared: Boolean(data.isShared) });
    return data.id;
  };

  const copyShareLink = async (id) => {
    const { data } = await api.post(`/api/trips/${id}/share`);
    onShared?.(true);
    const url = `${window.location.origin}/shared/${data.shareToken}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Public link copied to clipboard');
    } catch {
      toast(url, { duration: 8000 });
    }
  };

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
      setModal(null);
    } catch (err) {
      toast.error(errorMessage(err, 'Request failed. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const onSaveClick = () => {
    if (!requireLogin()) return;
    if (!tripId) {
      setTitle(defaultTitle);
      setModal('save');
      return;
    }
    run(async () => {
      await persist();
      toast.success('Trip updated');
    });
  };

  const onShareClick = () => {
    if (!requireLogin()) return;
    if (!tripId) {
      setTitle(defaultTitle);
      setModal('share');
      return;
    }
    run(async () => copyShareLink(await persist()));
  };

  const onConfirm = (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    run(async () => {
      const id = await persist(trimmed);
      if (modal === 'share') await copyShareLink(id);
      else toast.success('Trip saved');
    });
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={onSaveClick}
        disabled={busy}
        title={tripId ? 'Update saved trip' : 'Save trip'}
      >
        {tripId ? <Check size={15} strokeWidth={2} /> : <Bookmark size={15} strokeWidth={1.75} />}
        <span className="hide-mobile">{tripId ? 'Update' : 'Save'}</span>
      </button>
      <button
        type="button"
        className="btn btn-accent btn-sm"
        onClick={onShareClick}
        disabled={busy}
        title="Copy a public link to this trip"
      >
        <Share2 size={15} strokeWidth={1.75} />
        <span className="hide-mobile">Share</span>
      </button>

      {modal && (
        <Modal
          title={modal === 'share' ? 'Save & share trip' : 'Save trip'}
          description={
            modal === 'share'
              ? 'Name this trip to generate and copy a read-only public link.'
              : 'Name this trip so you can reopen or edit it later.'
          }
          onClose={() => setModal(null)}
          busy={busy}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)} disabled={busy}>
                Cancel
              </button>
              <button
                type="submit"
                form="save-trip-form"
                className="btn btn-accent"
                disabled={busy || !title.trim()}
              >
                {busy && <span className="spinner" />}
                {busy ? 'Saving…' : modal === 'share' ? 'Save & copy link' : 'Save trip'}
              </button>
            </>
          )}
        >
          <form id="save-trip-form" onSubmit={onConfirm}>
            <label className="field">
              <span className="field-label">Trip name</span>
              <input
                className="input"
                autoFocus
                value={title}
                maxLength={120}
                required
                placeholder="Weekend in Kochi…"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          </form>
        </Modal>
      )}
    </>
  );
};

export default SaveShareButtons;
