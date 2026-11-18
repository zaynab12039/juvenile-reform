
import { useMemo, useState } from 'react';
import { SearchIcon } from '../../components/Icons.jsx';

export default function ResidentList({ residents, selectedId, onSelect }) {
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('All');

  // Get available departments from the database records
  const departments = useMemo(() => {
    return [
      ...new Set(
        residents
          .map((r) => r.department)
          .filter(Boolean)
      )
    ];
  }, [residents]);

  // Search and filter residents
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return residents.filter((r) => {
      const matchesDepartment =
        dept === 'All' || r.department === dept;

      const matchesSearch =
        !q ||
        (r.name || '').toLowerCase().includes(q) ||
        (r.file_number || '').toLowerCase().includes(q);

      return matchesDepartment && matchesSearch;
    });
  }, [residents, query, dept]);

  return (
    <section className="card resident-list" aria-label="Resident list">

      {/* Search */}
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

      {/* Department filter */}
      <div className="filters">
        <label className="field">
          Department

          <select
            value={dept}
            onChange={(e) => setDept(e.target.value)}
          >
            <option value="All">All</option>

            {departments.map((department) => (
              <option key={department} value={department}>
                {department}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Residents */}
      <div className="stack" style={{ gap: 4 }}>

        {filtered.length === 0 && (
          <p className="small muted">
            No resident matches these filters.
          </p>
        )}

        {filtered.map((r) => (
          <button
            key={r.id}
            type="button"
            className="resident-row"
            aria-pressed={r.id === selectedId}
            onClick={() => onSelect(r.id)}
          >
            <span className="avatar avatar--sm" aria-hidden="true">
              {r.initials || (r.name || '?').slice(0, 2).toUpperCase()}
            </span>

            <span className="resident-row__main">
              <strong style={{ fontSize: 14 }}>
                {r.name}
              </strong>

              <span className="mono muted" style={{ fontSize: 12 }}>
                {r.file_number}
                {r.department ? ` · ${r.department}` : ''}
              </span>
            </span>

            <span className="resident-row__side">
              <strong style={{ fontSize: 12 }}>
                ID: {r.id}
              </strong>
            </span>
          </button>
        ))}

      </div>
    </section>
  );
}
