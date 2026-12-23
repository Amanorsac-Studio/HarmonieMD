/** Red number on a menu item, e.g. people waiting to join. Shows nothing at 0. */
export default function CountBadge({ count, label }) {
  if (!count) return null
  return <span className="count-badge"><span aria-hidden="true">{count > 99 ? '99+' : count}</span><span className="sr-only">, {count} {label}</span></span>
}
