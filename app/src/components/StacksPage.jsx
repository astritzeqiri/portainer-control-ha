import StatusBadge from './StatusBadge.jsx';

function StacksPage({ stacks, loading, onSelectStack }) {
  if (loading) {
    return <div className="empty">Loading stacks…</div>;
  }

  if (stacks.length === 0) {
    return <div className="empty">No stacks found.</div>;
  }

  return (
    <section className="panel">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Type</th>
            <th>Status</th>
            <th>Containers</th>
          </tr>
        </thead>
        <tbody>
          {stacks.map((stack) => (
            <tr
              key={stack.id}
              className="clickable-row"
              onClick={() => onSelectStack(stack.id)}
            >
              <td className="stack-name">{stack.name}</td>
              <td>{stack.type}</td>
              <td><StatusBadge value={stack.status} /></td>
              <td>{stack.containerCount ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default StacksPage;
