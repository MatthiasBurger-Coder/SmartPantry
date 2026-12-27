type Handler = (error: Error, fatal?: boolean) => void;
type Tracker = {
  allRejections: boolean;
  onUnhandled: (id: number, reason: unknown) => void;
  onHandled: (id: number) => void;
};
type Runtime = {
  ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(handler: Handler): void };
  HermesInternal?: { enablePromiseRejectionTracker?(tracker: Tracker): void };
};

export function subscribeErrors(capture: (error: unknown, code: 'UI_ERROR' | 'UNHANDLED_REJECTION') => void,
                                runtime: Runtime = globalThis as Runtime) {
  const utils = runtime.ErrorUtils;
  const previous = utils?.getGlobalHandler();
  const handler: Handler = (error, fatal) => {
    try { capture(error, 'UI_ERROR'); } finally { previous?.(error, fatal); }
  };
  if (previous) utils?.setGlobalHandler(handler);
  // Hermes aktiviert den RN-Tracker standardmäßig nur in Entwicklungsbuilds.
  const defaults: Tracker = __DEV__ ? require('react-native/Libraries/promiseRejectionTrackingOptions').default
    : { allRejections: true, onUnhandled() {}, onHandled() {} };
  const hermes = runtime.HermesInternal;
  hermes?.enablePromiseRejectionTracker?.({
    ...defaults, onUnhandled(id, reason) {
      try { capture({}, 'UNHANDLED_REJECTION'); } finally { defaults.onUnhandled(id, reason); }
    }
  });
  return () => {
    if (previous && utils?.getGlobalHandler() === handler) utils.setGlobalHandler(previous);
    hermes?.enablePromiseRejectionTracker?.(defaults);
  };
}
