import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { AppState, Text } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { defaultDatabaseDirectory, openDatabaseAsync } from 'expo-sqlite';
import { BufferedLogger, captureFailures, type AppLogger } from '@smartpantry/logging';
import { HttpLogTransport } from '@smartpantry/logging/http';
import { SQLiteLogBuffer } from './SQLiteLogBuffer';
import { backendRequest } from './backend';
import { subscribeErrors } from './runtimeErrors';

const Context = createContext<AppLogger | undefined>(undefined);
export const useLogger = () => useContext(Context);
const buffer = new SQLiteLogBuffer(() => openDatabaseAsync('events.db', {}, defaultDatabaseDirectory + '/telemetry'));

function createLogger() {
  const request = backendRequest(process.env.EXPO_PUBLIC_API_URL);
  const transport = request ? new HttpLogTransport(request) : { send: async () => ({ status: 400 }) };
  return new BufferedLogger(buffer, transport, {
    source: 'MOBILE', uuid: randomUUID, now: Date.now, active: false, online: false
  });
}

class ErrorBoundary extends React.Component<React.PropsWithChildren<{ capture: ReturnType<typeof captureFailures> }>> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.capture(error, 'UI_ERROR'); }
  render() {
    return this.state.failed
      ? <Text accessible accessibilityRole="alert">Die Ansicht konnte nicht geladen werden.</Text>
      : this.props.children;
  }
}

export function LoggerProvider({ children }: React.PropsWithChildren) {
  const logger = useMemo(createLogger, []);
  const capture = useMemo(() => captureFailures(logger), [logger]);
  useEffect(() => {
    let mounted = true;
    let active = AppState.currentState === 'active';
    let connected = false;
    let observed = false;
    const enabled = !!backendRequest(process.env.EXPO_PUBLIC_API_URL) && process.env.EXPO_PUBLIC_DEMO !== '1';
    const refresh = () => logger.setState(active, enabled && connected);
    const errors = subscribeErrors(capture);
    const app = AppState.addEventListener('change', state => { active = state === 'active'; refresh(); });
    const network = addNetworkStateListener(state => {
      observed = true;
      connected = !!state.isConnected;
      refresh();
    });
    refresh();
    void getNetworkStateAsync().then(state => {
      if (!mounted || observed) return;
      connected = !!state.isConnected;
      refresh();
    }).catch(() => {});
    return () => {
      mounted = false;
      errors();
      app.remove();
      network.remove();
      logger.setState(false, false);
    };
  }, [logger, capture]);
  return <Context.Provider value={logger}><ErrorBoundary capture={capture}>{children}</ErrorBoundary></Context.Provider>;
}
