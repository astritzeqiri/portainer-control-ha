import StatusBadge from './StatusBadge.jsx';

function isRunning(state) {
  return String(state || '').toLowerCase() === 'running';
}

function ContainerRow({
  container,
  stack,
  mqttAvailable,
  busyAction,
  mqttBusyId,
  onAction,
  onMqttToggle,
  onDisplayNameChange
}) {
  const running = isRunning(container.state);
  const busy = busyAction?.containerId === container.id ? busyAction.action : '';
  const mqttBusy = mqttBusyId === container.id;
  const mqttEnabled = !!container.mqtt?.enabled;
  const displayName = container.mqtt?.displayName || '';

  return (
    <tr>
      <td>
        <div className="container-name-cell">
          <span>{container.name}</span>
          {mqttEnabled ? (
            <input
              type="text"
              className="display-name-input"
              value={displayName}
              disabled={mqttBusy}
              onChange={(event) => onDisplayNameChange(container, event.target.value, false)}
              onBlur={(event) => onDisplayNameChange(container, event.target.value, true)}
              aria-label={`Home Assistant name for ${container.name}`}
            />
          ) : null}
        </div>
      </td>
      <td className="muted">{container.image}</td>
      <td><StatusBadge value={container.state} /></td>
      <td className="ha-cell">
        <label className="ha-toggle" title={mqttAvailable ? 'Expose in Home Assistant via MQTT' : 'Enable MQTT in add-on configuration'}>
          <input
            type="checkbox"
            checked={mqttEnabled}
            disabled={!mqttAvailable || mqttBusy}
            onChange={(event) => onMqttToggle(container, event.target.checked)}
          />
          <span>HA</span>
        </label>
      </td>
      <td className="actions">
        <button
          type="button"
          className="btn btn-small"
          disabled={!!busy || running}
          onClick={() => onAction(container.id, 'start')}
        >
          {busy === 'start' ? 'Starting…' : 'Start'}
        </button>
        <button
          type="button"
          className="btn btn-small btn-danger"
          disabled={!!busy || !running}
          onClick={() => onAction(container.id, 'stop')}
        >
          {busy === 'stop' ? 'Stopping…' : 'Stop'}
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={!!busy || !running}
          onClick={() => onAction(container.id, 'restart')}
        >
          {busy === 'restart' ? 'Restarting…' : 'Restart'}
        </button>
      </td>
    </tr>
  );
}

export default ContainerRow;
