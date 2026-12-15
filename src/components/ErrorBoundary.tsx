import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('GOD PANEL ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-4">
          <div className="porcelain-card max-w-md w-full p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold text-[#151922]">
              Something interrupted your session
            </h1>
            <p className="text-sm text-[#5A6170] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 px-4 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Reload GOD PANEL
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
