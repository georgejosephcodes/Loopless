import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Link2,
  Link2Off,
  Trash2,
  Pencil,
  MapPin,
  Route,
  Plus,
  Search,
  ArrowUpRight,
  RotateCw,
  Compass,
} from 'lucide-react';
import toast from 'react-hot-toast';
import AppBar from '../components/AppBar';
import Logo from '../components/Logo';
import Modal from '../components/Modal';
import EmptyState from '../components/EmptyState';
import { LostCompassIllustration, EmptyAtlasIllustration } from '../components/Illustrations';
import { useApi, errorMessage } from '../lib/api';
import './Trips.css';

const MyTrips = ({ onTripSync }) => {
  const navigate = useNavigate();
  const api = useApi();
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'shared'
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [revoking, setRevoking] = useState(null);
  const [deleteChatOnRevoke, setDeleteChatOnRevoke] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingTripId, setPendingTripId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/api/trips');
      setTrips(data.trips);
    } catch (err) {
      setError(errorMessage(err, 'Could not load your trips'));
    }
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredTrips = useMemo(() => {
    if (!trips) return [];
    const q = search.trim().toLowerCase();
    return trips.filter((tr) => {
      if (filter === 'shared' && !tr.isShared) return false;
      if (q && !tr.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [trips, search, filter]);

  const patch = (id, changes) =>
    setTrips((list) => list.map((tr) => (tr.id === id ? { ...tr, ...changes } : tr)));

  const open = async (id) => {
    setPendingTripId(id);
    try {
      const { data } = await api.get(`/api/trips/${id}`);
      const s = data.snapshot;
      const base = {
        locations: s.locations,
        mode: s.mode,
        matrix: s.matrix,
        durationMatrix: s.durationMatrix,
        estimatedMatrix: s.estimatedMatrix,
        routeGeometry: s.routeGeometry,
        settings: s.settings,
        tripId: data.id,
        title: data.title,
        isShared: Boolean(data.isShared),
      };
      onTripSync?.({ id: data.id, title: data.title, isShared: Boolean(data.isShared) });
      if (s.itinerary?.length) {
        navigate('/itinerary', {
          state: { ...base, itinerary: s.itinerary, totalDistanceKm: s.totalDistanceKm },
        });
      } else {
        navigate('/result', { state: { ...base, distance: s.totalDistanceKm } });
      }
    } catch (err) {
      toast.error(errorMessage(err, 'Could not open trip'));
    } finally {
      setPendingTripId(null);
    }
  };

  const startRename = (trip) => {
    setTitle(trip.title);
    setRenaming(trip);
  };

  const confirmRename = async (e) => {
    e.preventDefault();
    const next = title.trim();
    if (!next || next === renaming.title) {
      setRenaming(null);
      return;
    }
    setBusy(true);
    try {
      await api.put(`/api/trips/${renaming.id}`, { title: next });
      patch(renaming.id, { title: next });
      setRenaming(null);
      toast.success('Trip renamed');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not rename trip'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    setBusy(true);
    try {
      await api.delete(`/api/trips/${deleting.id}`);
      setTrips((list) => list.filter((tr) => tr.id !== deleting.id));
      onTripSync?.((prev) =>
        prev.id === deleting.id ? { id: null, title: null, isShared: false } : prev
      );
      setDeleting(null);
      toast.success('Trip deleted');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete trip'));
    } finally {
      setBusy(false);
    }
  };

  const share = async (trip) => {
    setPendingTripId(trip.id);
    try {
      const { data } = await api.post(`/api/trips/${trip.id}/share`);
      const url = `${window.location.origin}/shared/${data.shareToken}`;
      patch(trip.id, { isShared: true, shareToken: data.shareToken });
      try {
        await navigator.clipboard.writeText(url);
        toast.success('Share link copied to clipboard');
      } catch {
        toast(url, { duration: 8000 });
      }
    } catch (err) {
      toast.error(errorMessage(err, 'Could not create share link'));
    } finally {
      setPendingTripId(null);
    }
  };

  const startRevoke = (trip) => {
    setDeleteChatOnRevoke(false);
    setRevoking(trip);
  };

  const confirmRevoke = async () => {
    setBusy(true);
    try {
      await api.delete(`/api/trips/${revoking.id}/share?deleteChat=${Boolean(deleteChatOnRevoke)}`);
      patch(revoking.id, { isShared: false, shareToken: null });
      onTripSync?.((prev) =>
        prev.id === revoking.id ? { ...prev, isShared: false } : prev
      );
      setRevoking(null);
      toast.success(deleteChatOnRevoke ? 'Sharing turned off & chat deleted' : 'Public sharing turned off');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not turn off sharing'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-shell">
      <AppBar
        left={(
          <>
            <Logo to="/plan" />
            <span className="nav-divider" aria-hidden="true" />
            <nav className="appbar-nav" aria-label="Primary">
              <Link to="/" className="nav-link">Home</Link>
              <Link to="/plan" className="nav-link">Planner</Link>
              <Link to="/trips" className="nav-link is-active">My trips</Link>
            </nav>
          </>
        )}
        right={(
          <button type="button" className="btn btn-accent btn-sm" onClick={() => navigate('/plan')}>
            <Plus size={15} strokeWidth={2} />
            <span className="hide-mobile">New route</span>
          </button>
        )}
      />

      <div className="page-scroll">
        <main className="trips-container">
          <div className="trips-header">
            <div>
              <h1 className="trips-heading">Saved trips</h1>
              <p className="trips-sub">Reopen optimized routes, adjust schedules, or manage public share links.</p>
            </div>
            {trips && trips.length > 0 && (
              <span className="num badge badge-accent">
                {trips.length} {trips.length === 1 ? 'route' : 'routes'}
              </span>
            )}
          </div>

          {trips && trips.length > 0 && (
            <div className="trips-toolbar">
              <div className="trips-search">
                <Search size={15} strokeWidth={1.75} aria-hidden="true" />
                <input
                  type="search"
                  className="input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by trip name…"
                  aria-label="Filter saved trips"
                />
              </div>

              <div className="chip-row" role="group" aria-label="Filter trips">
                <button
                  type="button"
                  className={`chip${filter === 'all' ? ' is-active' : ''}`}
                  onClick={() => setFilter('all')}
                  aria-pressed={filter === 'all'}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`chip${filter === 'shared' ? ' is-active' : ''}`}
                  onClick={() => setFilter('shared')}
                  aria-pressed={filter === 'shared'}
                >
                  Shared ({trips.filter((t) => t.isShared).length})
                </button>
              </div>
            </div>
          )}

          {error && (
            <div role="alert" className="trips-status-panel">
              <LostCompassIllustration />
              <span className="trips-status-code">{error}</span>
              <h2>Oops — we lost the signal to your trips</h2>
              <p>
                Your saved routes are safe, we just could not reach the server right now.
                Check your connection or retry in a moment.
              </p>
              <div className="trips-status-actions">
                <button
                  type="button"
                  className="btn btn-accent"
                  onClick={load}
                >
                  <RotateCw size={15} strokeWidth={1.75} />
                  Try again
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate('/plan')}
                >
                  <Compass size={15} strokeWidth={1.75} />
                  Open Trip Planner
                </button>
              </div>
            </div>
          )}

          {trips === null && !error && (
            <div className="trips-grid" role="status" aria-label="Loading saved trips">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton" style={{ height: 150 }} />
              ))}
            </div>
          )}

          {trips?.length === 0 && (
            <div className="trips-status-panel">
              <EmptyAtlasIllustration />
              <h2>No saved trips yet</h2>
              <p>
                Plot your stops in Trip Planner, solve the shortest driving loop, and save it here to
                reopen or share anytime.
              </p>
              <div className="trips-status-actions">
                <button type="button" className="btn btn-accent" onClick={() => navigate('/plan')}>
                  <Compass size={15} strokeWidth={1.75} />
                  Plan your first route
                </button>
              </div>
            </div>
          )}

          {trips?.length > 0 && filteredTrips.length === 0 && (
            <div className="trips-empty-box">
              <EmptyState
                icon={Search}
                title="No matching trips"
                action={
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setSearch('');
                      setFilter('all');
                    }}
                  >
                    Reset filters
                  </button>
                }
              >
                No saved routes matched your current filter.
              </EmptyState>
            </div>
          )}

          {filteredTrips.length > 0 && (
            <div className="trips-grid">
              {filteredTrips.map((trip) => (
                <article key={trip.id} className="trip-card">
                  <div>
                    <div className="trip-top">
                      <h2 className="trip-title truncate" title={trip.title}>{trip.title}</h2>
                      {trip.isShared && <span className="badge badge-teal">Shared</span>}
                    </div>

                    <div className="trip-meta" style={{ marginTop: 10 }}>
                      <span className="trip-meta-item num">
                        <MapPin size={14} strokeWidth={1.75} style={{ color: 'var(--origin)' }} />
                        {trip.stops} stops
                      </span>
                      <span className="trip-meta-item num">
                        <Route size={14} strokeWidth={1.75} style={{ color: 'var(--accent)' }} />
                        {Number(trip.totalDistanceKm).toFixed(2)} km
                      </span>
                      <span className="trip-date">
                        {new Intl.DateTimeFormat(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        }).format(new Date(trip.updatedAt))}
                      </span>
                    </div>
                  </div>

                  <div className="trip-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => open(trip.id)}
                      disabled={pendingTripId !== null}
                    >
                      Open{' '}
                      {pendingTripId === trip.id ? (
                        <span className="spinner" />
                      ) : (
                        <ArrowUpRight size={14} strokeWidth={1.75} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => share(trip)}
                      disabled={pendingTripId !== null}
                      title="Copy public link"
                    >
                      <Link2 size={14} strokeWidth={1.75} />
                      {trip.isShared ? 'Copy link' : 'Share'}
                    </button>
                    {trip.isShared && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        onClick={() => startRevoke(trip)}
                        title="Turn off sharing"
                        aria-label={`Turn off sharing for ${trip.title}`}
                      >
                        <Link2Off size={15} strokeWidth={1.75} />
                      </button>
                    )}
                    <span style={{ flex: 1 }} />
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      onClick={() => startRename(trip)}
                      title="Rename trip"
                      aria-label={`Rename ${trip.title}`}
                    >
                      <Pencil size={15} strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm trip-delete"
                      onClick={() => setDeleting(trip)}
                      title="Delete trip"
                      aria-label={`Delete ${trip.title}`}
                    >
                      <Trash2 size={15} strokeWidth={1.75} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>
      </div>

      {renaming && (
        <Modal
          title="Rename trip"
          onClose={() => setRenaming(null)}
          busy={busy}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setRenaming(null)} disabled={busy}>
                Cancel
              </button>
              <button type="submit" form="rename-form" className="btn btn-accent" disabled={busy || !title.trim()}>
                {busy && <span className="spinner" />}
                Save name
              </button>
            </>
          )}
        >
          <form id="rename-form" onSubmit={confirmRename}>
            <label className="field">
              <span className="field-label">Trip name</span>
              <input
                className="input"
                autoFocus
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
          </form>
        </Modal>
      )}

      {revoking && (
        <Modal
          title="Turn off public sharing?"
          description={`The share link for "${revoking.title}" will stop working and live chat viewers will be disconnected.`}
          onClose={() => setRevoking(null)}
          busy={busy}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setRevoking(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmRevoke} disabled={busy}>
                {busy && <span className="spinner" />} Turn off sharing
              </button>
            </>
          )}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={deleteChatOnRevoke}
              onChange={(e) => setDeleteChatOnRevoke(e.target.checked)}
              disabled={busy}
              style={{ width: 16, height: 16, accentColor: 'var(--danger)' }}
            />
            <span>Also delete chat history for this trip</span>
          </label>
        </Modal>
      )}

      {deleting && (
        <Modal
          title="Delete this trip?"
          description={`"${deleting.title}" will be permanently deleted${
            deleting.isShared ? ', and its public share link will immediately stop working' : ''
          }.`}
          onClose={() => setDeleting(null)}
          busy={busy}
          actions={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleting(null)} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmDelete} disabled={busy}>
                {busy && <span className="spinner" />} Delete trip
              </button>
            </>
          )}
        />
      )}
    </div>
  );
};

export default MyTrips;
