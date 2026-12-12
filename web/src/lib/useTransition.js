import { useLayoutEffect, useRef, useState } from 'react'

/** Screen depth: tab roots 0, pushed screens deeper. Drives push / pop / fade. */
export function useTransition(screenKey, depth) {
  const prev = useRef({ key: screenKey, depth })
  const skip = useRef(false)
  const [kind, setKind] = useState('none')
  useLayoutEffect(() => {
    const p = prev.current
    if (p.key !== screenKey) {
      setKind(skip.current ? 'none' : depth > p.depth ? 'push' : depth < p.depth ? 'pop' : 'fade')
      skip.current = false
      prev.current = { key: screenKey, depth }
    }
  }, [screenKey, depth])
  return { kind, skipNext: () => { skip.current = true } }
}
