export default function RewardsCatalogue({ rewards, canManage }) {
  return (
    <section className="card">
      <div className="card__head">
        <h2>Rewards catalogue</h2>
        {canManage && <button type="button" className="btn">Add reward</button>}
      </div>
      <div className="grid-auto" style={{ '--min': '200px' }}>
        {rewards.map((w) => (
          <div key={w.id} className="reward">
            <strong style={{ fontSize: 15 }}>{w.name}</strong>
            <span className="small muted">{w.desc}</span>
            <div className="reward__foot">
              <strong style={{ fontSize: 16 }}>{w.cost} pts</strong>
              <button type="button" className="btn btn--sm">Redeem</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
