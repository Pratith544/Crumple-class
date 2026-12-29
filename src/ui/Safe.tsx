import { Component, type ReactNode } from 'react';

/** If a screen ever breaks, say so and offer a way out, instead of showing an empty page. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() {
    if (!this.state.broken) return this.props.children;
    return <main className="failed"><h1>Crumple Class</h1><p role="alert">Something went wrong. Load the page again to keep playing.</p><button className="main" onClick={() => location.reload()}>Load again</button></main>;
  }
}
