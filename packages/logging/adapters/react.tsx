import React, { Component, createContext, useContext, useEffect, type ReactNode } from 'react';
import type { AppLogger } from '../application/model';

const Logger = createContext<AppLogger | null>(null);
export function useLogger() {
  const logger = useContext(Logger);
  if (!logger) throw new Error('LoggerProvider fehlt');
  return logger;
}

type Props = { logger: AppLogger; children: ReactNode };
export class ErrorBoundary extends Component<Props> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.logger.error('RENDER_FAILURE'); }
  render() {
    return this.state.failed
      ? <p role="alert">Anzeige fehlgeschlagen. Bitte die Seite neu laden.</p>
      : this.props.children;
  }
}

export function LoggerProvider({ logger, children }: Props) {
  useEffect(() => {
    const error = () => logger.error('WINDOW_ERROR');
    const rejection = () => logger.error('UNHANDLED_REJECTION');
    window.addEventListener('error', error);
    window.addEventListener('unhandledrejection', rejection);
    return () => {
      window.removeEventListener('error', error);
      window.removeEventListener('unhandledrejection', rejection);
    };
  }, [logger]);
  return <Logger.Provider value={logger}><ErrorBoundary logger={logger}>{children}</ErrorBoundary></Logger.Provider>;
}
