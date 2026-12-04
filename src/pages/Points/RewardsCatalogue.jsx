import { useState } from 'react';

function RewardForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? initial?.desc ?? '',
    costPoints:
      initial?.costPoints != null
        ? String(initial.costPoints)
        : initial?.cost != null
          ? String(initial.cost)
          : '',
    stock:
      initial?.stock === null || initial?.stock === undefined
        ? ''
        : String(initial.stock)
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const update = (key) => (event) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();

    const name = form.name.trim();
    const costPoints = Number(form.costPoints);

    if (!name) {
      setError('Give the reward a name.');
      return;
    }
    if (!Number.isInteger(costPoints) || costPoints <= 0) {
      setError('Cost must be a positive whole number.');
      return;
    }

    let stock = null;
    if (form.stock.trim() !== '') {
      stock = Number(form.stock);
      if (!Number.isInteger(stock) || stock < 0) {
        setError('Stock must be a whole number, or empty for unlimited.');
        return;
      }
    }

    setBusy(true);
    setError('');

    try {
      await onSubmit({
        name,
        description: form.description.trim(),
        costPoints,
        stock
      });
    } catch (err) {
      setError(err.message || 'Could not save the reward.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="reward reward--form" onSubmit={handleSubmit} noValidate>
      <label className="field">Name
        <input
          value={form.name}
          onChange={update('name')}
          maxLength={120}
          disabled={busy}
        />
      </label>

      <label className="field">Description
        <input
          value={form.description}
          onChange={update('description')}
          maxLength={500}
          disabled={busy}
        />
      </label>

      <div className="two-cols">
        <label className="field">Cost (points)
          <input
            type="number"
            min="1"
            step="1"
            value={form.costPoints}
            onChange={update('costPoints')}
            disabled={busy}
          />
        </label>

        <label className="field">Stock (empty = unlimited)
          <input
            type="number"
            min="0"
            step="1"
            value={form.stock}
            onChange={update('stock')}
            disabled={busy}
          />
        </label>
      </div>

      {error && <span className="field__error" role="alert">{error}</span>}

      <div className="reward__foot">
        <button type="submit" className="btn btn--sm btn--primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        <button type="button" className="btn btn--sm" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function RewardsCatalogue({
  rewards,
  canManage,
  canRedeem,
  onRedeem,
  onCreate,
  onUpdate,
  onRemove,
  redeemingId = null
}) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  const handleRemove = async (reward) => {
    setRemovingId(reward.id);
    try {
      await onRemove(reward.id);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <section className="card">
      <div className="card__head">
        <h2>Rewards catalogue</h2>
        {canManage && !adding && (
          <button
            type="button"
            className="btn"
            onClick={() => setAdding(true)}
          >
            Add reward
          </button>
        )}
      </div>

      {rewards.length === 0 && !adding && (
        <p className="small muted">No rewards in the catalogue.</p>
      )}

      <div className="grid-auto" style={{ '--min': '200px' }}>
        {adding && (
          <RewardForm
            submitLabel="Add reward"
            onCancel={() => setAdding(false)}
            onSubmit={async (fields) => {
              await onCreate(fields);
              setAdding(false);
            }}
          />
        )}

        {rewards.map((reward) =>
          editingId === reward.id ? (
            <RewardForm
              key={reward.id}
              initial={reward}
              submitLabel="Save changes"
              onCancel={() => setEditingId(null)}
              onSubmit={async (fields) => {
                await onUpdate(reward.id, fields);
                setEditingId(null);
              }}
            />
          ) : (
            <div key={reward.id} className="reward">
              <strong style={{ fontSize: 15 }}>{reward.name}</strong>
              <span className="small muted">{reward.desc}</span>
              <span className="small muted">
                {reward.stock === null
                  ? 'Unlimited stock'
                  : `${reward.stock} in stock`}
              </span>

              <div className="reward__foot">
                <strong style={{ fontSize: 16 }}>{reward.cost} pts</strong>

                {canRedeem && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => onRedeem(reward)}
                    disabled={!reward.available || redeemingId === reward.id}
                  >
                    {redeemingId === reward.id ? 'Redeeming…' : 'Redeem'}
                  </button>
                )}

                {!canRedeem && (
                  <span className="small muted">Supervisor redeems</span>
                )}
              </div>

              {canManage && (
                <div className="reward__actions">
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => setEditingId(reward.id)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => handleRemove(reward)}
                    disabled={removingId === reward.id}
                  >
                    {removingId === reward.id ? 'Removing…' : 'Remove'}
                  </button>
                </div>
              )}
            </div>
          )
        )}
      </div>
    </section>
  );
}
