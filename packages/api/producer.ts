// Vertragsreferenz für #10. Der Adapter übergibt die Prüfung aus dem v1-Schema.
export function clientEvent(input: Record<string, unknown>, valid: (batch: unknown) => boolean) {
  const { source, eventCode, eventId, timestamp, correlationId } = input;
  const event = { source, level: 'ERROR', eventCode, eventId, timestamp,
    ...(correlationId === undefined ? {} : { correlationId }) };
  return valid({ schemaVersion: 1, events: [event] }) ? event : undefined;
}
