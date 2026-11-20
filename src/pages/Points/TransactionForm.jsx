import { useEffect, useMemo, useState } from 'react';

// Award: applied immediately. Deduction: created as PENDING for a supervisor.
export default function TransactionForm({
  rules,
  residents,
  residentId,
  onResidentChange,
  onSubmit,
  busy = false
}) {
  const [type, setType] = useState('AWARD');
  const [ruleId, setRuleId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const rulesForType = useMemo(
    () => rules.filter((rule) => rule.type === type),
    [rules, type]
  );

  const selectedRule =
    rulesForType.find((rule) => rule.id === Number(ruleId)) ??
    rulesForType[0] ??
    null;

  // Keep the selection valid when the type or the role-filtered list changes.
  useEffect(() => {
    if (rulesForType.length === 0) {
      setRuleId('');
      return;
    }
    if (!rulesForType.some((rule) => rule.id === Number(ruleId))) {
      setRuleId(String(rulesForType[0].id));
    }
  }, [rulesForType, ruleId]);

  const changeType = (next) => {
    setType(next);
    const first = rules.find((rule) => rule.type === next);
    setRuleId(first ? String(first.id) : '');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!selectedRule) {
      setError('No rule is available for your role.');
      return;
    }

    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Write a reason before saving.');
      return;
    }
    if (trimmed.length < 5) {
      setError('The reason must be at least 5 characters.');
      return;
    }

    setError('');
    const saved = await onSubmit({
      type,
      rule: selectedRule,
      residentId,
      reason: trimmed
    });

    if (saved !== false) setReason('');
  };

  const disabled = busy || residents.length === 0;

  return (
    <form className="card points-form" onSubmit={handleSubmit} noValidate>
      <h2 style={{ fontSize: 17 }}>Record a transaction</h2>

      <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
        <legend className="small muted" style={{ marginBottom: 6 }}>Type</legend>
        <div className="segmented">
          <button
            type="button"
            aria-pressed={type === 'AWARD'}
            onClick={() => changeType('AWARD')}
            disabled={busy}
          >
            Award points
          </button>
          <button
            type="button"
            aria-pressed={type === 'DEDUCTION'}
            onClick={() => changeType('DEDUCTION')}
            disabled={busy}
          >
            Request deduction
          </button>
        </div>
      </fieldset>

      <label className="field">Resident
        <select
          value={residentId ?? ''}
          onChange={(event) => onResidentChange(Number(event.target.value))}
          disabled={disabled}
        >
          {residents.map((resident) => (
            <option key={resident.id} value={resident.id}>
              {resident.name} · {resident.file_number}
            </option>
          ))}
        </select>
      </label>

      <label className="field">Rule
        <select
          value={selectedRule?.id ?? ''}
          onChange={(event) => setRuleId(event.target.value)}
          disabled={disabled || rulesForType.length === 0}
        >
          {rulesForType.map((rule) => (
            <option key={rule.id} value={rule.id}>
              {rule.label} · {rule.points > 0 ? `+${rule.points}` : rule.points}
            </option>
          ))}
        </select>
        <span className="field__hint">
          The amount comes from the rule and cannot be typed freely.
        </span>
      </label>

      {rulesForType.length === 0 && (
        <p className="notice notice--warning" style={{ margin: 0 }}>
          No {type === 'AWARD' ? 'award' : 'deduction'} rule is available for your
          role.
        </p>
      )}

      <label className="field">Reason (required)
        <textarea
          rows={3}
          placeholder="Describe what happened"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
          aria-invalid={Boolean(error)}
          disabled={disabled}
        />
        {error && <span className="field__error">{error}</span>}
      </label>

      {type === 'DEDUCTION' && (
        <p className="notice notice--warning" style={{ margin: 0 }}>
          Deductions are applied only after a supervisor approves them.
        </p>
      )}

      <button
        type="submit"
        className="btn btn--primary"
        disabled={disabled || !selectedRule}
      >
        {busy
          ? 'Saving…'
          : type === 'AWARD'
            ? 'Award points'
            : 'Send for approval'}
      </button>
    </form>
  );
}
