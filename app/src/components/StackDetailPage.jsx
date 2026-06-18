import { useCallback, useEffect, useState } from 'react';
import ContainerRow from './ContainerRow.jsx';
import StatusBadge from './StatusBadge.jsx';

function StackDetailPage({ stackId, onBack }) {
  const [stack, setStack] = useState(null);
  const [containers, setContainers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState(null);

  const loadContainers = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/stacks/${stackId}/containers`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load containers');
      setStack(json.stack || null);
      setContainers(Array.isArray(json.containers) ? json.containers : []);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [stackId]);

  useEffect(() => {
    setLoading(true);
    loadContainers();
  }, [loadContainers]);

  useEffect(() => {
    const es = new EventSource('/events');
    es.addEventListener('state', () => loadContainers());
    return () => es.close();
  }, [loadContainers]);

  async function handleAction(containerId, action) {
    setBusyAction({ containerId, action });
    setError('');
    try {
      const res = await fetch(`/containers/${containerId}/${action}`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Action failed');
      await loadContainers();
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <>
      <nav className="breadcrumb">
        <button type="button" className="btn btn-link" onClick={onBack}>
          ← Stacks
        </button>
        <span>/</span>
        <span>{stack?.name || `Stack ${stackId}`}</span>
        {stack?.status ? <StatusBadge value={stack.status} /> : null}
      </nav>

      {error ? <div className="alert">{error}</div> : null}

      {loading ? (
        <div className="empty">Loading containers…</div>
      ) : (
        <section className="panel">
          {containers.length === 0 ? (
            <div className="empty">No containers found for this stack.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Image</th>
                  <th>State</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((container) => (
                  <ContainerRow
                    key={container.id}
                    container={container}
                    busyAction={busyAction}
                    onAction={handleAction}
                  />
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}

export default StackDetailPage;
