// Placeholder rows shaped like the content that is on its way, so a screen keeps
// its layout while it loads instead of flashing "nothing here" and then jumping.
export function ListSkeleton({ rows = 4, square = true, label = 'Loading' }) {
  return (
    <div className="skel-list" role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel-row">
          {square && <span className="skel skel-sq" />}
          <div className="skel-lines">
            <span className="skel skel-l1" style={{ width: `${62 - (i % 3) * 9}%` }} />
            <span className="skel skel-l2" />
          </div>
        </div>
      ))}
    </div>
  )
}
