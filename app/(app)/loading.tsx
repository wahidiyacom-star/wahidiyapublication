export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <div style={{ height: 30, width: 220, borderRadius: 8, background: "var(--border)", marginBottom: 24 }} />
      <div className="stats">{[0, 1, 2, 3].map((i) => <div key={i} className="card stat" style={{ height: 96 }} />)}</div>
      <div className="card" style={{ height: 320 }} />
    </div>
  );
}
