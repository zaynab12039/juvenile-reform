import StatusPill from '../../components/StatusPill.jsx';

export default function PendingDeductions({ items, canApprove, onDecide }) {
  const waiting = items.filter((i) => i.status === 'PENDING').length;

  return (
    <section className="card points-queue">
      <div className="card__head">
        <h2>Pending deductions</h2>
        <StatusPill tone="warning">{waiting} waiting</StatusPill>
      </div>

      {items.length === 0 && <p className="small muted">No deduction requests.</p>}

      {items.map((q) => (
        <div key={q.id} className="queue-item">
          <div className="queue-item__top">
            <strong style={{ fontSize: 14 }}>
              {q.resident} · <span className="amount--minus">{q.amount} pts</span>
            </strong>
            <span className="muted" style={{ fontSize: 12 }}>{q.by} · {q.when}</span>
          </div>
          <span className="small" style={{ color: 'var(--ink-2)' }}>{q.rule} — “{q.reason}”</span>

          {q.status === 'PENDING' && canApprove && (
            <div style={{ display: 'flex', gap: 8 }}>
              {/* TODO: api(`/point-transactions/${q.id}/approve`, { method: 'POST' }) */}
              <button type="button" className="btn btn--sm btn--primary" onClick={() => onDecide(q.id, 'APPROVED')}>Approve</button>
              <button type="button" className="btn btn--sm" onClick={() => onDecide(q.id, 'REJECTED')}>Reject</button>
            </div>
          )}
          {q.status === 'PENDING' && !canApprove && (
            <StatusPill tone="warning">Waiting for a supervisor</StatusPill>
          )}
          {q.status === 'APPROVED' && <StatusPill tone="success">Approved · just now</StatusPill>}
          {q.status === 'REJECTED' && <StatusPill tone="danger">Rejected · just now</StatusPill>}
        </div>
      ))}
    </section>
  );
}
