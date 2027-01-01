"use client";

import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export class GameErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || "WebGL or asset error" };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-rickshaw-dark flex flex-col items-center justify-center p-6 text-center text-white z-50">
          <h2 className="font-display text-2xl text-rickshaw-yellow mb-2">
            3D ENGINE RECOVERY
          </h2>
          <p className="text-sm text-slate-300 max-w-md mb-4">
            {this.state.message}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-sm"
          >
            RELOAD GAME
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
