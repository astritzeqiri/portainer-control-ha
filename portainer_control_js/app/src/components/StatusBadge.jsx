function StatusBadge({ value }) {
  const normalized = String(value || 'unknown').toLowerCase();
  const tone = ['running', 'active'].includes(normalized) ? 'ok' : 'muted';
  return <span className={`badge badge-${tone}`}>{value}</span>;
}

export default StatusBadge;
