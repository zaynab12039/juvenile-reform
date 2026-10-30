import { useMemo, useState } from 'react';
import { SearchIcon } from '../../components/Icons.jsx';

export default function ResidentList({ residents, selectedId, onSelect }) {
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('All');
  const [level, setLevel] = useState('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return residents.filter((r) =>
      (dept === 'All' || r.dept === dept) &&
      (level === 'All' || r.level === level) &&
      (!q || r.name.toLowerCase().includes(q) || r.file.toLowerCase().includes(q))
    );
  }, [residents, query, dept, level]);

  return (
    <section className="card resident-list" aria-label="Resident list">
      <label className="search">
        <SearchIcon />
        <span className="sr-only">Search residents</span>
        <input
          type="search"
          placeholder="Name or file number"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <div className="filters">
        <label className="field">Department
          <select value={dept} onChange={(e) => setDept(e.target.value)}>
            <option>All</option><option>Education</option><option>Workshops</option>
          </select>
        </label>
        <label className="field">Level
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            <option>All</option><option>Bronze</option><option>Silver</option><option>Gold</option>
          </select>
        </label>
        <label className="field">Status
          <select defaultValue="Active">
            <option>Active</option><option>Released</option>
          </select>
        </label>
      </div>

      <div className="stack" style={{ gap: 4 }}>
        {filtered.length === 0 && <p className="small muted">No resident matches these filters.</p>}
        {filtered.map((r) => (
          <button
            key={r.id}
            type="button"
            className="resident-row"
            aria-pressed={r.id === selectedId}
            onClick={() => onSelect(r.id)}
          >
            <span className="avatar avatar--sm" aria-hidden="true">{r.initials}</span>
            <span className="resident-row__main">
              <strong style={{ fontSize: 14 }}>{r.name}</strong>
              <span className="mono muted" style={{ fontSize: 12 }}>{r.file} · {r.dept}</span>
            </span>
            <span className="resident-row__side">
              <strong style={{ fontSize: 14 }}>{r.points} pts</strong>
              <span className="muted" style={{ fontSize: 12 }}>{r.level}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
