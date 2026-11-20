import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ROLES } from '../../config/navigation.js';
import PageHeader from '../../components/PageHeader.jsx';
import ProgressBar from '../../components/ProgressBar.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import TransactionForm from './TransactionForm.jsx';
import PendingDeductions from './PendingDeductions.jsx';
import RewardsCatalogue from './RewardsCatalogue.jsx';
import { history as initialHistory, levels, pendingDeductions, rewards } from './mockData.js';
import './Points.css';

const formatAmount = (n) => (n > 0 ? `+${n}` : `${n}`);

export default function Points() {
  const { user } = useAuth();
  const canApprove = [ROLES.SUPERVISOR, ROLES.ADMIN].includes(user.role);
  const [queue, setQueue] = useState(pendingDeductions);
  const [history, setHistory] = useState(initialHistory);

  const balance = 245;
  const nextLevelAt = 300;

  const handleSubmit = ({ type, rule, resident, reason }) => {
    if (type === 'AWARD') {
      setHistory((h) => [
        { id: Date.now(), date: 'Today', rule: rule.label, amount: rule.points, by: user.name, approver: '—' },
        ...h,
      ]);
    } else {
      setQueue((q) => [
        { id: Date.now(), resident: resident.label, amount: rule.points, rule: rule.label, reason, by: user.name, when: 'just now', status: 'PENDING' },
        ...q,
      ]);
    }
  };

  const handleDecide = (id, status) => {
    setQueue((q) => q.map((item) => (item.id === id ? { ...item, status } : item)));
  };

  return (
    <>
      <PageHeader title="Points and rewards" subtitle="Points never decide release, sentence or legal status" />
      <div className="content">
        <div className="row">
          <TransactionForm onSubmit={handleSubmit} />
          <PendingDeductions items={queue} canApprove={canApprove} onDecide={handleDecide} />
        </div>

        <div className="row">
          <section className="card points-balance">
            <div className="stack">
              <h2 style={{ fontSize: 17 }}>Youssef B.</h2>
              <span className="mono muted">R-2026-014</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 36, fontWeight: 600 }}>{balance}</span>
              <span className="muted" style={{ fontSize: 14 }}>pts · Silver level</span>
            </div>
            <ProgressBar value={balance} max={nextLevelAt} label="Progress to Gold level" />
            <span className="muted" style={{ fontSize: 12 }}>{nextLevelAt - balance} pts to Gold ({nextLevelAt} pts)</span>
            <div className="stack" style={{ gap: 6, paddingTop: 8, borderTop: '1px solid var(--line-soft)' }}>
              <span className="small muted">Levels</span>
              {levels.map((l) => (
                <div key={l.name} className="level-row" style={{ fontWeight: l.name === 'Silver' ? 600 : 400 }}>
                  <span>{l.name}{l.name === 'Silver' ? ' (current)' : ''}</span>
                  <span>{l.max ? `${l.min} – ${l.max}` : `${l.min} +`}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card points-history">
            <div className="card__head">
              <h2>Transaction history</h2>
              <span className="small muted">Read-only · kept in the audit log</span>
            </div>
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
                  {history.map((h) => (
                    <tr key={h.id}>
                      <td className="mono muted">{h.date}</td>
                      <td>{h.rule}</td>
                      <td className={h.amount > 0 ? 'amount--plus' : 'amount--minus'}>{formatAmount(h.amount)}</td>
                      <td>{h.by}</td>
                      <td>{h.approver}</td>
                      <td><StatusPill tone="success">Applied</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <RewardsCatalogue rewards={rewards} canManage={canApprove} />
      </div>
    </>
  );
}
