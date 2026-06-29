import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props { children: ReactNode }
interface State { error: Error | null }

/* Catches render-time errors anywhere below it so a single broken screen
   doesn't blank the whole dashboard. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Surface to the console; a real deployment would forward this to Sentry.
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#070c1b", color: "#f0f2f8", fontFamily: "Inter, sans-serif", padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 800, marginBottom: 8 }}>Something went wrong</h1>
          <p style={{ color: "#7880a0", fontSize: "0.9rem", lineHeight: 1.6, marginBottom: 20 }}>
            The dashboard hit an unexpected error. Reloading usually fixes it.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: "10px 18px", borderRadius: 12, border: "none", color: "#fff", fontWeight: 700, cursor: "pointer", background: "linear-gradient(135deg, #6366f1, #22d3ee)" }}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}
