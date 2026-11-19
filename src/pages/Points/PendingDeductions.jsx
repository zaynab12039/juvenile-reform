import StatusPill from '../../components/StatusPill.jsx';

const DECIDED = {
  APPROVED: { tone: 'success', label: 'Approved' },
  REJECTED: { tone: 'danger', label: 'Rejected' }
};

export default function PendingDeductions({
  items,
  canApprove,
  canSeeQueue = true,
  onDecide,
  busyId = null
}) {
  const waiting = items.filter((item) => item.status === 'PENDING').length;

  return (
    <section className="card points-queue">
      <div className="card__head">
        <h2>Pending deductions</h2>
        <StatusPill tone="warning">{waiting} waiting</StatusPill>
      </div>

      {!canSeeQueue && (
        <p className="small muted">
          Only a supervisor can see the approval queue.
        </p>
      )}

      {canSeeQueue && items.length === 0 && (
        <p className="small muted">No deduction requests.</p>
      )}

      {items.map((q) => {
        const decided = DECIDED[q.status];

        return (
          <div key={q.id} className="queue-item">
            <div className="queue-item__top">
              <strong style={{ fontSize: 14 }}>
                {q.resident} · <span className="amount--minus">{q.amount} pts</span>
              </strong>
              <span className="muted" style={{ fontSize: 12 }}>
                {q.by} · {q.when}
              </span>
            </div>
            <span className="small" style={{ color: 'var(--ink-2)' }}>
              {q.rule} — “{q.reason}”
            </span>

            {q.status === 'PENDING' && canApprove && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn--sm btn--primary"
                  onClick={() => onDecide(q.id, 'APPROVED')}
                  disabled={busyId === q.id}
                >
                  {busyId === q.id ? 'Saving…' : 'Approve'}
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => onDecide(q.id, 'REJECTED')}
                  disabled={busyId === q.id}
                >
                  Reject
                </button>
              </div>
            )}

            {q.status === 'PENDING' && !canApprove && (
              <StatusPill tone="warning">Waiting for a supervisor</StatusPill>
            )}

            {decided && (
              <StatusPill tone={decided.tone}>{decided.label}</StatusPill>
            )}
          </div>
        );
      })}
    </section>
  );
}
