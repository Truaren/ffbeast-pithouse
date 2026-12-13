import { Component, type ErrorInfo, type ReactNode } from "react";

import { useReportStore } from "@/components/report/report-store";

import { Button } from "./Button/Button";

/** Shows an error instead of an empty window if a page crashes. */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app_error">
        <h1>This page crashed</h1>
        <p>{this.state.error.message}</p>
        <div className="app_error_actions">
          <Button
            onClick={() => {
              window.location.hash = "#/";
              this.setState({ error: null });
            }}
          >
            Back to Dashboard
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              useReportStore.getState().open({
                message: [
                  `The page ${window.location.hash || "#/"} crashed: ${this.state.error?.message ?? ""}`,
                  "",
                  "What I did before: ",
                ].join("\n"),
              })
            }
          >
            Send report
          </Button>
        </div>
      </div>
    );
  }
}
