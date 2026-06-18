import { useCallback, useEffect, useState } from 'react';
import StackDetailPage from './components/StackDetailPage.jsx';
import StacksPage from './components/StacksPage.jsx';

function App() {
  const [selectedStackId, setSelectedStackId] = useState(null);
  const [endpointId, setEndpointId] = useState(null);
  const [stacks, setStacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStacks = useCallback(async () => {
    if (selectedStackId != null) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/stacks');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load stacks');
      setEndpointId(json.endpointId ?? null);
      setStacks(Array.isArray(json.stacks) ? json.stacks : []);
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [selectedStackId]);

  useEffect(() => {
    if (selectedStackId == null) {
      loadStacks();
    }
  }, [selectedStackId, loadStacks]);

  useEffect(() => {
    const es = new EventSource('/events');
    es.addEventListener('state', () => {
      if (selectedStackId == null) {
        loadStacks();
      }
    });
    return () => es.close();
  }, [loadStacks, selectedStackId]);

  const handleBack = useCallback(() => {
    setSelectedStackId(null);
    setLoading(true);
  }, []);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Portainer Control</h1>
          <p className="subtitle">
            {selectedStackId == null
              ? (endpointId != null ? `Endpoint ${endpointId}` : 'Loading endpoint…')
              : 'Manage stack containers'}
          </p>
        </div>
        {selectedStackId == null ? (
          <button type="button" className="btn" onClick={loadStacks} disabled={loading}>
            Refresh
          </button>
        ) : null}
      </header>

      {error ? <div className="alert">{error}</div> : null}

      {selectedStackId == null ? (
        <StacksPage
          stacks={stacks}
          loading={loading}
          onSelectStack={setSelectedStackId}
        />
      ) : (
        <StackDetailPage
          stackId={selectedStackId}
          onBack={handleBack}
        />
      )}
    </div>
  );
}

export default App;
