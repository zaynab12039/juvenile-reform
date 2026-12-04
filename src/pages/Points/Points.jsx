import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import TransactionForm from './TransactionForm.jsx';
import PendingDeductions from './PendingDeductions.jsx';
import RewardsCatalogue from './RewardsCatalogue.jsx';
import {
  approveDeduction,
  createPointTransaction,
  createReward,
  deactivateReward,
  fetchLevels,
  fetchPendingDeductions,
  fetchPointRules,
  fetchResidentBalance,
  fetchResidentHistory,
  fetchResidents,
  fetchRewards,
  redeemReward,
  rejectDeduction,
  updateReward
} from '../../api/points.js';
import './Points.css';

// The frontend uses short role names; the API stores canonical ones.
const CANONICAL_ROLES = {
  [ROLES.ADMIN]: 'system_admin',
  [ROLES.SUPERVISOR]: 'center_manager',
  [ROLES.EDUCATOR]: 'education_staff',
  [ROLES.TRAINER]: 'workshop_trainer',
  [ROLES.SOCIAL_WORKER]: 'social_worker',
  [ROLES.SUPERVISION]: 'supervision_staff'
};

const STATUS_LABELS = {
  PENDING: 'Pending',
  APPROVED: 'Applied',
  REJECTED: 'Rejected'
};

const STATUS_TONES = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger'
};

const formatAmount = (n) => (n > 0 ? `+${n}` : `${n}`);

export default function Points() {
  const { user } = useAuth();

  // Approval and redemption are supervisor-only in the API.
  const isSupervisor = user.role === ROLES.SUPERVISOR;
  const canManageRewards = isSupervisor || user.role === ROLES.ADMIN;

  const [residents, setResidents] = useState([]);
  const [rules, setRules] = useState([]);
  const [levels, setLevels] = useState([]);
  const [rewards, setRewards] = useState([]);
  const [pending, setPending] = useState([]);
  const [balance, setBalance] = useState(null);
  const [history, setHistory] = useState([]);

  const [selectedResidentId, setSelectedResidentId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [decidingId, setDecidingId] = useState(null);
  const [redeemingId, setRedeemingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const reload = () => setReloadKey((key) => key + 1);

  // Load the reference data once: residents, rules, levels and rewards.
  useEffect(() => {
    let cancelled = false;

    async function loadReferenceData() {
      try {
        setLoading(true);
        setError('');

        const [residentRows, ruleRows, levelRows, rewardRows] = await Promise.all([
          fetchResidents(),
          fetchPointRules({ active: true }),
          fetchLevels(),
          fetchRewards({ active: true })
        ]);

        if (cancelled) return;

        setResidents(residentRows);
        setRules(ruleRows);
        setLevels(levelRows);
        setRewards(rewardRows);
        setSelectedResidentId(
          (current) => current ?? residentRows[0]?.id ?? null
        );
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load points data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadReferenceData();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load the selected resident's balance and history.
  useEffect(() => {
    if (!selectedResidentId) return undefined;

    let cancelled = false;

    async function loadResident() {
      try {
        setDetailLoading(true);
        setError('');

        const [balanceRow, historyRows] = await Promise.all([
          fetchResidentBalance(selectedResidentId),
          fetchResidentHistory(selectedResidentId, { limit: 100 })
        ]);

        if (cancelled) return;

        setBalance(balanceRow);
        setHistory(historyRows);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not load this resident.');
        }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    }

    loadResident();

    return () => {
      cancelled = true;
    };
  }, [selectedResidentId, reloadKey]);

  // The approval queue is only exposed to supervisors by the API.
  useEffect(() => {
    if (!isSupervisor) {
      setPending([]);
      return undefined;
    }

    let cancelled = false;

    async function loadQueue() {
      try {
        const items = await fetchPendingDeductions();
        if (!cancelled) setPending(items);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || 'Could not load the approval queue.');
        }
      }
    }

    loadQueue();

    return () => {
      cancelled = true;
    };
  }, [isSupervisor, reloadKey]);

  const canonicalRole = CANONICAL_ROLES[user.role] ?? user.role;

  // Hide rules the API would refuse for this role.
  const availableRules = useMemo(
    () =>
      rules.filter((rule) => {
        const allowed = Array.isArray(rule.allowedRoles)
          ? rule.allowedRoles
          : [];
        return allowed.length === 0 || allowed.includes(canonicalRole);
      }),
    [rules, canonicalRole]
  );

  const nextLevel =
    balance?.nextLevelAt != null
      ? levels.find((level) => level.minPoints === balance.nextLevelAt)
      : null;

  async function refreshRewards() {
    try {
      setRewards(await fetchRewards({ active: true }));
    } catch (err) {
      setError(err.message || 'Could not refresh the rewards catalogue.');
    }
  }

  async function handleSubmit({ type, rule, reason }) {
    if (!selectedResidentId) return false;

    setBusy(true);
    setError('');
    setNotice('');

    try {
      await createPointTransaction({
        residentId: selectedResidentId,
        ruleId: rule.id,
        reason,
        type
      });

      setNotice(
        type === 'AWARD'
          ? 'Points awarded.'
          : 'Deduction sent to a supervisor for approval.'
      );
      reload();
      return true;
    } catch (err) {
      setError(err.message || 'Could not save the transaction.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleDecide(id, status) {
    setDecidingId(id);
    setError('');
    setNotice('');

    try {
      if (status === 'APPROVED') {
        await approveDeduction(id);
        setNotice('Deduction approved.');
      } else {
        await rejectDeduction(id);
        setNotice('Deduction rejected.');
      }
      reload();
    } catch (err) {
      setError(err.message || 'Could not update the deduction.');
    } finally {
      setDecidingId(null);
    }
  }

  async function handleRedeem(reward) {
    if (!selectedResidentId) return;

    setRedeemingId(reward.id);
    setError('');
    setNotice('');

    try {
      await redeemReward(selectedResidentId, reward.id);
      setNotice(`Redeemed “${reward.name}”.`);
      reload();
      await refreshRewards();
    } catch (err) {
      setError(err.message || 'Could not redeem this reward.');
    } finally {
      setRedeemingId(null);
    }
  }

  async function handleCreateReward(fields) {
    await createReward(fields);
    setNotice('Reward added to the catalogue.');
    await refreshRewards();
  }

  async function handleUpdateReward(id, fields) {
    await updateReward(id, fields);
    setNotice('Reward updated.');
    await refreshRewards();
  }

  async function handleRemoveReward(id) {
    setError('');
    setNotice('');

    try {
      await deactivateReward(id);
      setNotice('Reward removed from the catalogue.');
      await refreshRewards();
    } catch (err) {
      setError(err.message || 'Could not remove the reward.');
    }
  }

  return (
    <>
      <PageHeader
        title="Points and rewards"
        subtitle="Points never decide release, sentence or legal status"
      />

      <div className="content">
        {loading && <p className="muted">Loading points data…</p>}

        {error && (
          <p className="notice notice--danger" role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}

        {notice && (
          <p className="toast" role="status">
            {notice}
          </p>
        )}

        {!loading && !error && residents.length === 0 && (
          <p className="muted">No residents found in the database.</p>
        )}

        {!loading && residents.length > 0 && (
          <>
            <div className="row">
              <TransactionForm
                rules={availableRules}
                residents={residents}
                residentId={selectedResidentId}
                onResidentChange={(id) => {
                  setSelectedResidentId(id);
                  setNotice('');
                }}
                onSubmit={handleSubmit}
                busy={busy}
              />

              <PendingDeductions
                items={pending}
                canApprove={isSupervisor}
                canSeeQueue={isSupervisor}
                onDecide={handleDecide}
                busyId={decidingId}
              />
            </div>

            <div className="row">
              <section className="card points-balance">
                <div className="stack">
                  <h2 style={{ fontSize: 17 }}>
                    {balance?.residentName ?? 'Resident'}
                  </h2>
                  <span className="mono muted">
                    {balance?.fileNumber ?? '—'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ fontSize: 36, fontWeight: 600 }}>
                    {balance?.balance ?? '—'}
                  </span>
                  <span className="muted" style={{ fontSize: 14 }}>
                    pts · {balance?.level ?? 'No level'}
                  </span>
                </div>

                {balance?.nextLevelAt != null ? (
                  <>
                    <ProgressBar
                      value={balance.balance}
                      max={balance.nextLevelAt}
                      label={`Progress to ${nextLevel?.name ?? 'the next level'}`}
                    />
                    <span className="muted" style={{ fontSize: 12 }}>
                      {balance.pointsToNextLevel} pts to {nextLevel?.name ?? 'the next level'} (
                      {balance.nextLevelAt} pts)
                    </span>
                  </>
                ) : (
                  <span className="muted" style={{ fontSize: 12 }}>
                    {balance ? 'Top level reached.' : 'Loading balance…'}
                  </span>
                )}

                <div
                  className="stack"
                  style={{
                    gap: 6,
                    paddingTop: 8,
                    borderTop: '1px solid var(--line-soft)'
                  }}
                >
                  <span className="small muted">Levels</span>
                  {levels.map((level) => {
                    const current = balance?.levelId === level.id;
                    return (
                      <div
                        key={level.id}
                        className="level-row"
                        style={{ fontWeight: current ? 600 : 400 }}
                      >
                        <span>
                          {level.name}
                          {current ? ' (current)' : ''}
                        </span>
                        <span>
                          {level.max != null
                            ? `${level.min} – ${level.max}`
                            : `${level.min} +`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="card points-history">
                <div className="card__head">
                  <h2>Transaction history</h2>
                  <span className="small muted">Read-only · kept in the audit log</span>
                </div>

                {detailLoading && <p className="small muted">Loading history…</p>}

                {!detailLoading && history.length === 0 && (
                  <p className="small muted">No transactions for this resident.</p>
                )}

                {!detailLoading && history.length > 0 && (
                  <div className="table-wrap">
                    <table className="table" style={{ minWidth: 620 }}>
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Rule</th>
                          <th scope="col">Amount</th>
                          <th scope="col">Recorded by</th>
                          <th scope="col">Approved by</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.map((entry) => (
                          <tr key={entry.id}>
                            <td className="mono muted">{entry.date ?? '—'}</td>
                            <td>
                              {entry.rule}
                              {entry.reason && entry.reason !== entry.rule && entry.type !== 'ADJUSTMENT' && (
                                <span className="small muted" style={{ display: 'block' }}>{entry.reason}</span>
                              )}
                            </td>
                            <td
                              className={
                                entry.amount > 0 ? 'amount--plus' : 'amount--minus'
                              }
                            >
                              {formatAmount(entry.amount)}
                            </td>
                            <td>{entry.by}</td>
                            <td>{entry.approver}</td>
                            <td>
                              <StatusPill tone={STATUS_TONES[entry.status] ?? 'neutral'}>
                                {STATUS_LABELS[entry.status] ?? entry.status}
                              </StatusPill>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            <RewardsCatalogue
              rewards={rewards}
              canManage={canManageRewards}
              canRedeem={isSupervisor}
              onRedeem={handleRedeem}
              onCreate={handleCreateReward}
              onUpdate={handleUpdateReward}
              onRemove={handleRemoveReward}
              redeemingId={redeemingId}
            />
          </>
        )}
      </div>
    </>
  );
}
