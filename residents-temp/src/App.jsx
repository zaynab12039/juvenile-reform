
import { useState } from "react";
import "./App.css";

const initialResidents = [
  {
    id: "R001",
    name: "Amine Ben Ali",
    age: 16,
    department: "Education",
    level: "Level 2",
    status: "Active",
  },
  {
    id: "R002",
    name: "Sara Mansouri",
    age: 17,
    department: "Social Support",
    level: "Level 3",
    status: "Active",
  },
  {
    id: "R003",
    name: "Youssef Trabelsi",
    age: 15,
    department: "Education",
    level: "Level 1",
    status: "Under Review",
  },
  {
    id: "R004",
    name: "Mariam Haddad",
    age: 16,
    department: "Workshops",
    level: "Level 2",
    status: "Inactive",
  },
  {
    id: "R005",
    name: "Omar Gharbi",
    age: 18,
    department: "Social Support",
    level: "Level 3",
    status: "Active",
  },
];

function App() {
  const [residents] = useState(initialResidents);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("All");
  const [level, setLevel] = useState("All");
  const [status, setStatus] = useState("All");
  const [selectedResident, setSelectedResident] = useState(null);

  const filteredResidents = residents.filter((resident) => {
    const matchesSearch =
      resident.name.toLowerCase().includes(search.toLowerCase()) ||
      resident.id.toLowerCase().includes(search.toLowerCase());

    return (
      matchesSearch &&
      (department === "All" || resident.department === department) &&
      (level === "All" || resident.level === level) &&
      (status === "All" || resident.status === status)
    );
  });

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">J</div>
          <div>
            <h2>JuvenileCare</h2>
            <span>Reform Management</span>
          </div>
        </div>

        <p className="nav-label">MAIN MENU</p>

        <nav>
          <button className="nav-item">▦ Dashboard</button>
          <button className="nav-item active">♙ Residents</button>
          <button className="nav-item">◎ Workshops</button>
          <button className="nav-item">☆ Points & Rewards</button>
          <button className="nav-item">▤ Medical Records</button>
          <button className="nav-item">◷ Reports</button>
        </nav>

        <div className="sidebar-bottom">
          <div className="user-avatar">RA</div>
          <div>
            <strong>Administrator</strong>
            <span>Staff account</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Main Menu /</span>
            <strong> Residents</strong>
          </div>
          <div className="topbar-right">
            <span className="online-dot"></span>
            System online
          </div>
        </header>

        <section className="page-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">RESIDENT MANAGEMENT</p>
              <h1>Residents</h1>
              <p className="subtitle">
                Manage resident profiles and follow-up information.
              </p>
            </div>

            <button
              className="primary-button"
              onClick={() =>
                alert("The Add Resident form will be implemented next.")
              }
            >
              + Add Resident
            </button>
          </div>

          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Total residents</span>
              <strong>{residents.length}</strong>
              <span className="stat-note">Registered in the system</span>
            </div>

            <div className="stat-card">
              <span className="stat-label">Active residents</span>
              <strong>
                {residents.filter((r) => r.status === "Active").length}
              </strong>
              <span className="stat-note">Currently active</span>
            </div>

            <div className="stat-card">
              <span className="stat-label">Under review</span>
              <strong>
                {residents.filter((r) => r.status === "Under Review").length}
              </strong>
              <span className="stat-note">Require follow-up</span>
            </div>
          </div>

          <section className="residents-panel">
            <div className="panel-heading">
              <div>
                <h2>Resident directory</h2>
                <p>Search and filter resident records.</p>
              </div>
              <span className="record-count">
                {filteredResidents.length} records
              </span>
            </div>

            <div className="filters">
              <input
                type="search"
                placeholder="Search by name or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search residents"
              />

              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                aria-label="Filter by department"
              >
                <option value="All">All departments</option>
                <option value="Education">Education</option>
                <option value="Social Support">Social Support</option>
                <option value="Workshops">Workshops</option>
              </select>

              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                aria-label="Filter by level"
              >
                <option value="All">All levels</option>
                <option value="Level 1">Level 1</option>
                <option value="Level 2">Level 2</option>
                <option value="Level 3">Level 3</option>
              </select>

              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                aria-label="Filter by status"
              >
                <option value="All">All statuses</option>
                <option value="Active">Active</option>
                <option value="Under Review">Under Review</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Resident</th>
                    <th>Age</th>
                    <th>Department</th>
                    <th>Level</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredResidents.map((resident) => (
                    <tr key={resident.id}>
                      <td>
                        <div className="resident-cell">
                          <div className="resident-avatar">
                            {resident.name
                              .split(" ")
                              .map((part) => part[0])
                              .slice(0, 2)
                              .join("")}
                          </div>
                          <div>
                            <strong>{resident.name}</strong>
                            <span>{resident.id}</span>
                          </div>
                        </div>
                      </td>
                      <td>{resident.age}</td>
                      <td>{resident.department}</td>
                      <td>{resident.level}</td>
                      <td>
                        <span
                          className={`status-badge ${resident.status
                            .toLowerCase()
                            .replace(" ", "-")}`}
                        >
                          {resident.status}
                        </span>
                      </td>
                      <td>
                        <button
                          className="view-button"
                          onClick={() => setSelectedResident(resident)}
                        >
                          View profile →
                        </button>
                      </td>
                    </tr>
                  ))}

                  {filteredResidents.length === 0 && (
                    <tr>
                      <td colSpan="6" className="empty-state">
                        No residents match your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {selectedResident && (
            <div
              className="modal-backdrop"
              onClick={() => setSelectedResident(null)}
            >
              <section
                className="profile-modal"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="profile-title"
              >
                <button
                  className="close-button"
                  onClick={() => setSelectedResident(null)}
                  aria-label="Close profile"
                >
                  ×
                </button>

                <p className="eyebrow">RESIDENT PROFILE</p>
                <div className="profile-avatar">
                  {selectedResident.name
                    .split(" ")
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <h2 id="profile-title">{selectedResident.name}</h2>
                <p className="profile-id">{selectedResident.id}</p>

                <div className="profile-details">
                  <div>
                    <span>Age</span>
                    <strong>{selectedResident.age}</strong>
                  </div>
                  <div>
                    <span>Department</span>
                    <strong>{selectedResident.department}</strong>
                  </div>
                  <div>
                    <span>Level</span>
                    <strong>{selectedResident.level}</strong>
                  </div>
                  <div>
                    <span>Status</span>
                    <strong>{selectedResident.status}</strong>
                  </div>
                </div>

                <p className="demo-notice">
                  Demonstration profile using fictional data.
                </p>
              </section>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
