import { Component } from 'react'

/** Shows a way back instead of a blank page if any screen fails to draw. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Screen failed to draw:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#F7F6F2', fontFamily: 'Inter, system-ui, sans-serif', color: '#202724' }}>
        <div style={{ maxWidth: 420, background: '#fff', border: '1px solid #E4E1D9', borderRadius: 12, padding: 28 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>Something went wrong on this screen</h1>
          <p style={{ margin: '10px 0 20px', fontSize: 15, lineHeight: 1.5, color: '#5E6863' }}>
            Your songs and recordings are safe. Reload to carry on; unsaved recordings stay on this device.
          </p>
          <button type="button" onClick={() => window.location.reload()}
            style={{ font: 'inherit', fontWeight: 600, fontSize: 15, padding: '10px 18px', borderRadius: 8, border: 0, background: '#204C3B', color: '#fff', cursor: 'pointer' }}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}
