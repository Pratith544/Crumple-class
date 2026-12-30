import { Component, type ReactNode } from 'react';

/** If anything ever breaks, say so and offer a way out, instead of showing an empty page or a picture that has stopped. */
export class Safe extends Component<{ children: ReactNode }, { broken: Error | null }> {
  state = { broken: null as Error | null };
  static getDerivedStateFromError(e: unknown) { return { broken: e instanceof Error ? e : new Error(String(e)) }; }
  render() {
    const { broken } = this.state;
    if (!broken) return this.props.children;
    return (
      <main className="failed">
        <h1>Crumple Class</h1>
        <p role="alert">Something went wrong. Load the page again to keep playing.</p>
        <button className="main" onClick={() => location.reload()}>Load again</button>
        <p className="small">If it keeps happening, send a picture of this page to whoever told you about the game. What went wrong: {broken.message.slice(0, 200)}</p>
      </main>
    );
  }
}
