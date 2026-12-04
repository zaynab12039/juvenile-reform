import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../../components/PageHeader.jsx';
import { api, getAccessToken, refreshSession } from '../../api/client.js';

// FR-23 / US-20: monthly progress report per resident, generated as a PDF by the API (PDFKit)
// and stored with its sha256. Medical information is never included.

const SECTIONS = [
  { key: 'admin', label: 'Administrative summary' },
  { key: 'workshops', label: 'Workshops, attendance and skills' },
  { key: 'points', label: 'Points, level and rewards' },
  { key: 'incidents', label: 'Incidents and emergency alerts' },
];

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Default: the previous calendar month.
const lastMonth = () => {
  const now = new Date();
  return { from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)) };
};
const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function downloadPdf(report) {
  const url = `/api/reports/${report.id}/pdf`;
  let res = await fetch(url, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
  if (res.status === 401 && (await refreshSession())) {
    res = await fetch(url, { headers: { Authorization: `Bearer ${getAccessToken()}` } });
  }
  if (!res.ok) throw new Error('Download failed.');
  const blob = await res.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${report.reference}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function Reports() {
  const [searchParams] = useSearchParams();
  const [residents, setResidents] = useState([]);
  const [residentId, setResidentId] = useState(searchParams.get('resident') || '');
  const [{ from, to }, setPeriod] = useState(lastMonth);
  const [sections, setSections] = useState(() => Object.fromEntries(SECTIONS.map((s) => [s.key, true])));
  const [observations, setObservations] = useState('');
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/residents').then((d) => setResidents(d.data || [])).catch((err) => setError(err.message));
    api('/reports').then((d) => setHistory(d.reports)).catch((err) => setError(err.message));
  }, []);

  const generate = async (e) => {
    e.preventDefault();
    if (!residentId) return setError('Choose a resident.');
    if (!from || !to) return setError('Choose the start and end dates.');
    if (from > to) return setError('The start date must be before the end date.');
    const chosen = SECTIONS.filter((s) => sections[s.key]).map((s) => s.key);
    if (chosen.length === 0 && !observations.trim()) return setError('Choose at least one section.');
    setError('');
    setBusy(true);
    try {
      const { report } = await api(`/reports/resident/${residentId}`, {
        method: 'POST',
        body: { from, to, sections: chosen, observations },
      });
      setHistory((h) => [report, ...h]);
      await downloadPdf(report);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const download = (report) => downloadPdf(report).catch((err) => setError(err.message));

  return (
    <>
      <PageHeader title="Reports" subtitle="Monthly progress reports in PDF for the juvenile judge" />
      <div className="content">
        <div className="row">
          <form className="card" style={{ flex: '1 1 360px' }} onSubmit={generate} noValidate>
            <h2 style={{ fontSize: 17 }}>Generate a progress report</h2>
            <label className="field">Resident
              <select value={residentId} onChange={(e) => setResidentId(e.target.value)}>
                <option value="">Choose a resident</option>
                {residents.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.file_number}</option>)}
              </select>
            </label>
            <div className="two-cols">
              <label className="field">From<input type="date" value={from} max={to} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} /></label>
              <label className="field">To<input type="date" value={to} min={from} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} /></label>
            </div>
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <legend className="small muted" style={{ marginBottom: 6 }}>Sections to include</legend>
              {SECTIONS.map((s) => (
                <label key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, minHeight: 32, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sections[s.key]}
                    onChange={() => setSections((x) => ({ ...x, [s.key]: !x[s.key] }))}
                    style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
                  />
                  {s.label}
                </label>
              ))}
            </fieldset>
            <label className="field">Observations for the judge (optional)
              <textarea rows={4} value={observations} onChange={(e) => setObservations(e.target.value)} maxLength={4000}
                placeholder="e.g. Calmer since joining the carpentry workshop, helps the newer residents." />
            </label>
            <p className="small muted" style={{ margin: 0 }}>Medical information is never included in these reports.</p>
            {error && <span className="field__error" role="alert">{error}</span>}
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Generating…' : 'Generate PDF'}</button>
          </form>

          <section className="card" style={{ flex: '2 1 480px' }}>
            <div className="card__head">
              <h2>Generated reports</h2>
              <span className="small muted">Stored as generated · every download is in the audit log</span>
            </div>
            {history.length === 0 ? <p className="empty">No report generated yet.</p> : (
              <div className="table-wrap">
                <table className="table" style={{ minWidth: 560 }}>
                  <thead>
                    <tr><th scope="col">Reference</th><th scope="col">Resident</th><th scope="col">Period</th><th scope="col">By</th><th scope="col"><span className="sr-only">Download</span></th></tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="mono" style={{ whiteSpace: 'nowrap' }}>{h.reference}<div className="small muted">{fmtTime(h.generatedAt)}</div></td>
                        <td>{h.residentName}<div className="small muted">{h.fileNumber}</div></td>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(h.from)} – {fmtDate(h.to)}</td>
                        <td>{h.generatedBy}</td>
                        <td><button type="button" className="btn btn--sm" onClick={() => download(h)}>Download</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
