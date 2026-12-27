import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { captureFailures } from '@smartpantry/logging';
import { createLogger } from '@smartpantry/logging/admin';

const Context = createContext(null);
export const useLogger = () => useContext(Context);

class ErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { this.props.capture(error, 'UI_ERROR'); }
  render() {
    return this.state.failed ? <main role="alert">Die Ansicht konnte nicht geladen werden.</main> : this.props.children;
  }
}

export function LoggerProvider({ children, logger }) {
  const instance = useMemo(() => logger ?? createLogger({ active: false }), [logger]);
  const capture = useMemo(() => captureFailures(instance), [instance]);
  useEffect(() => {
    const refresh = () => instance.setState(!document.hidden, navigator.onLine);
    const error = event => capture(event.error ?? event, 'UI_ERROR');
    const reject = event => capture(event.promise ?? event, 'UNHANDLED_REJECTION');
    const handlers = { error, unhandledrejection: reject, online: refresh, offline: refresh };
    for (const [name, handler] of Object.entries(handlers)) window.addEventListener(name, handler);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      for (const [name, handler] of Object.entries(handlers)) window.removeEventListener(name, handler);
      document.removeEventListener('visibilitychange', refresh);
      instance.setState(false, false);
    };
  }, [instance, capture]);
  return <Context.Provider value={instance}><ErrorBoundary capture={capture}>{children}</ErrorBoundary></Context.Provider>;
}
