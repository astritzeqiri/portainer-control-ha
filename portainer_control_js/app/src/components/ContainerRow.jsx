import StatusBadge from './StatusBadge.jsx';

function isRunning(state) {
  return String(state || '').toLowerCase() === 'running';
}

function ContainerRow({ container, busyAction, onAction }) {
  const running = isRunning(container.state);
  const busy = busyAction?.containerId === container.id ? busyAction.action : '';

  return (
    <tr>
      <td>{container.name}</td>
      <td className="muted">{container.image}</td>
      <td><StatusBadge value={container.state} /></td>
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
