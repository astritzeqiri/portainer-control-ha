import { useCallback, useEffect, useState } from 'react';
import ContainerRow from './ContainerRow.jsx';
import StatusBadge from './StatusBadge.jsx';

function StackDetailPage({ stackId, onBack }) {
  const [stack, setStack] = useState(null);
  const [containers, setContainers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState(null);
  const [mqttBusyId, setMqttBusyId] = useState('');
  const [mqttAvailable, setMqttAvailable] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [pullImage, setPullImage] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [stackMqttBusy, setStackMqttBusy] = useState(false);

  const loadContainers = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`stacks/${stackId}/containers`);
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
    fetch('mqtt/status')
      .then((res) => res.json())
      .then((json) => setMqttAvailable(!!json.enabled))
      .catch(() => setMqttAvailable(false));
  }, []);

  useEffect(() => {
    const es = new EventSource('events');
    es.addEventListener('state', () => loadContainers());
    return () => es.close();
  }, [loadContainers]);

  function updateContainerMqtt(containerId, mqttPatch) {
    setContainers((current) =>
      current.map((item) =>
        item.id === containerId
          ? { ...item, mqtt: { ...item.mqtt, ...mqttPatch } }
          : item
      )
    );
  }

  async function handleMqttToggle(container, enabled) {
    if (!stack) return;
    setMqttBusyId(container.id);
    setError('');
    try {
      const res = await fetch('mqtt/selections', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          containerId: container.id,
          stackId: stack.id,
          stackName: stack.name,
          containerName: container.name,
          enabled,
          displayName: container.mqtt?.displayName,
          state: container.state
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to update Home Assistant selection');
      updateContainerMqtt(container.id, {
        enabled,
        displayName: json.entry?.displayName || container.mqtt?.displayName
      });
    } catch (e) {
      setError(String(e?.message || e));
      await loadContainers();
    } finally {
      setMqttBusyId('');
    }
  }

  async function handleDisplayNameChange(container, displayName, save) {
    updateContainerMqtt(container.id, { displayName });
    if (!save || !container.mqtt?.enabled) return;

    setMqttBusyId(container.id);
    setError('');
    try {
      const res = await fetch(`mqtt/selections/${encodeURIComponent(container.id)}/display-name`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName, state: container.state })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to update entity name');
      updateContainerMqtt(container.id, { displayName: json.entry?.displayName || displayName });
    } catch (e) {
      setError(String(e?.message || e));
      await loadContainers();
    } finally {
      setMqttBusyId('');
    }
  }

  function openUpdateModal() {
    setPullImage(false);
    setShowUpdateModal(true);
  }

  function closeUpdateModal() {
    if (updating) return;
    setShowUpdateModal(false);
  }

  async function handleUpdateStack() {
    if (!stack) return;
    setUpdating(true);
    setError('');
    try {
      const res = await fetch(`stacks/${stack.id}/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pullImage })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to update the stack');
      setShowUpdateModal(false);
      await loadContainers();
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      setUpdating(false);
    }
  }

  function updateStackMqtt(mqttPatch) {
    setStack((current) =>
      current ? { ...current, mqtt: { ...current.mqtt, ...mqttPatch } } : current
    );
  }

  async function handleStackMqttToggle(enabled) {
    if (!stack) return;
    setStackMqttBusy(true);
    setError('');
    try {
      const res = await fetch('mqtt/stack-selections', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stackId: stack.id,
          stackName: stack.name,
          enabled,
          displayName: stack.mqtt?.displayName
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to update Home Assistant selection');
      updateStackMqtt({
        enabled,
        displayName: json.entry?.displayName || stack.mqtt?.displayName
      });
    } catch (e) {
      setError(String(e?.message || e));
      await loadContainers();
    } finally {
      setStackMqttBusy(false);
    }
  }

  async function handleStackDisplayNameChange(displayName, save) {
    updateStackMqtt({ displayName });
    if (!save || !stack?.mqtt?.enabled) return;

    setStackMqttBusy(true);
    setError('');
    try {
      const res = await fetch(`mqtt/stack-selections/${encodeURIComponent(stack.id)}/display-name`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to update entity name');
      updateStackMqtt({ displayName: json.entry?.displayName || displayName });
    } catch (e) {
      setError(String(e?.message || e));
      await loadContainers();
    } finally {
      setStackMqttBusy(false);
    }
  }

  async function handleAction(containerId, action) {
    setBusyAction({ containerId, action });
    setError('');
    try {
      const res = await fetch(`containers/${containerId}/${action}`, { method: 'POST' });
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
        <button
          type="button"
          className="btn btn-small stack-update-btn"
          disabled={!stack || updating}
          onClick={openUpdateModal}
        >
          Update the stack
        </button>
      </nav>

      <div className="stack-controls">
        <label
          className="ha-toggle"
          title={mqttAvailable ? 'Expose stack update buttons in Home Assistant via MQTT' : 'Enable MQTT in add-on configuration'}
        >
          <input
            type="checkbox"
            checked={!!stack?.mqtt?.enabled}
            disabled={!stack || !mqttAvailable || stackMqttBusy}
            onChange={(event) => handleStackMqttToggle(event.target.checked)}
          />
          <span>Expose stack update in Home Assistant</span>
        </label>
        {stack?.mqtt?.enabled ? (
          <input
            type="text"
            className="display-name-input"
            value={stack.mqtt.displayName || ''}
            disabled={stackMqttBusy}
            onChange={(event) => handleStackDisplayNameChange(event.target.value, false)}
            onBlur={(event) => handleStackDisplayNameChange(event.target.value, true)}
            aria-label={`Home Assistant name for stack ${stack.name}`}
          />
        ) : null}
      </div>

      {!mqttAvailable ? (
        <div className="notice">
          MQTT is disabled in add-on configuration. Enable it to expose stacks and containers in Home Assistant.
        </div>
      ) : (
        <div className="notice">
          Check HA to expose a container in Home Assistant. Each selected container creates 4 entities: Status, Start, Stop, Restart.
          Enabling “Expose stack update” adds 2 buttons: Update, and Update (re-pull image).
        </div>
      )}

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
                  <th>HA</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((container) => (
                  <ContainerRow
                    key={container.id}
                    container={container}
                    stack={stack}
                    mqttAvailable={mqttAvailable}
                    busyAction={busyAction}
                    mqttBusyId={mqttBusyId}
                    onAction={handleAction}
                    onMqttToggle={handleMqttToggle}
                    onDisplayNameChange={handleDisplayNameChange}
                  />
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {showUpdateModal ? (
        <div className="modal-overlay" onClick={closeUpdateModal}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-stack-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              onClick={closeUpdateModal}
              disabled={updating}
              aria-label="Close"
            >
              ×
            </button>
            <div className="modal-icon" aria-hidden="true">⚠️</div>
            <h2 id="update-stack-title" className="modal-title">Are you sure?</h2>
            <p className="modal-text">Do you want to force an update of the stack?</p>
            <label className="modal-toggle">
              <span>Re-pull image and redeploy</span>
              <input
                type="checkbox"
                checked={pullImage}
                disabled={updating}
                onChange={(event) => setPullImage(event.target.checked)}
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                onClick={closeUpdateModal}
                disabled={updating}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleUpdateStack}
                disabled={updating}
              >
                {updating ? 'Updating…' : 'Update'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default StackDetailPage;
