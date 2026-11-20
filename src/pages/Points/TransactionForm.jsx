import { useState } from 'react';
import { pointRules, residentOptions } from './mockData.js';

// Award: applied immediately. Deduction: created as PENDING for a supervisor.
export default function TransactionForm({ onSubmit }) {
  const [type, setType] = useState('AWARD');
  const [residentId, setResidentId] = useState(residentOptions[0].id);
  const rules = pointRules.filter((r) => r.type === type);
  const [ruleId, setRuleId] = useState(rules[0].id);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const changeType = (next) => {
    setType(next);
    setRuleId(pointRules.find((r) => r.type === next).id);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Write a reason before saving.');
      return;
    }
    const rule = pointRules.find((r) => r.id === Number(ruleId));
    const resident = residentOptions.find((r) => r.id === Number(residentId));
    // TODO: api('/point-transactions', { method: 'POST', body: { residentId, ruleId, reason } })
    onSubmit({ type, rule, resident, reason: reason.trim() });
    setReason('');
  };

  return (
    <form className="card points-form" onSubmit={handleSubmit} noValidate>
      <h2 style={{ fontSize: 17 }}>Record a transaction</h2>

      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend className="small muted" style={{ marginBottom: 6 }}>Type</legend>
        <div className="segmented">
          <button type="button" aria-pressed={type === 'AWARD'} onClick={() => changeType('AWARD')}>Award points</button>
          <button type="button" aria-pressed={type === 'DEDUCTION'} onClick={() => changeType('DEDUCTION')}>Request deduction</button>
        </div>
      </fieldset>

      <label className="field">Resident
        <select value={residentId} onChange={(e) => setResidentId(e.target.value)}>
          {residentOptions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </label>

      <label className="field">Rule
        <select value={ruleId} onChange={(e) => setRuleId(e.target.value)}>
          {rules.map((r) => (
            <option key={r.id} value={r.id}>{r.label} · {r.points > 0 ? `+${r.points}` : r.points}</option>
          ))}
        </select>
        <span className="field__hint">The amount comes from the rule and cannot be typed freely.</span>
      </label>

      <label className="field">Reason (required)
        <textarea
          rows={3}
          placeholder="Describe what happened"
          value={reason}
          onChange={(e) => { setReason(e.target.value); setError(''); }}
          aria-invalid={Boolean(error)}
        />
        {error && <span className="field__error">{error}</span>}
      </label>

      {type === 'DEDUCTION' && (
        <p className="notice notice--warning" style={{ margin: 0 }}>
          Deductions are applied only after a supervisor approves them.
        </p>
      )}

      <button type="submit" className="btn btn--primary">
        {type === 'AWARD' ? 'Award points' : 'Send for approval'}
      </button>
    </form>
  );
}
