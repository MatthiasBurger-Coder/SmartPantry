import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { isBackendReady } from '@smartpantry/api';
import tokens from '@smartpantry/design-system/native';

interface Props {
  request: typeof fetch | undefined;
  demo?: boolean;
}

export function Connection({ request, demo }: Props) {
  const colors = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [ready, setReady] = useState<boolean | null>(null);
  const running = useRef(false);

  async function check() {
    if (!request || running.current) return;
    running.current = true;
    setReady(null);
    setReady(await isBackendReady(request));
    running.current = false;
  }

  useEffect(() => { void check(); }, []);

  const pending = !!request && ready === null;
  const status = !request ? 'Serveradresse fehlt oder ist ungültig'
    : pending ? 'Prüfe Verbindung …' : ready ? 'Server bereit' : 'Server nicht verfügbar';
  const badge = {
    backgroundColor: pending ? colors.pending : ready ? colors['success-bg'] : colors['error-bg'],
    color: pending ? colors['on-pending'] : ready ? colors['success-text'] : colors['error-text']
  };

  return (
    <ScrollView contentContainerStyle={styles.page} style={{ backgroundColor: colors.background }}>
      <Text style={[styles.brand, { color: colors.action }]}>SmartPantry</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Verbindung</Text>
        {demo && <Text style={{ color: colors.text }}>Demo · Simulierte Serverantworten</Text>}
        <Text accessibilityLiveRegion="polite" style={[styles.status, badge]}>{status}</Text>
        {request && <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: pending }}
          disabled={pending}
          onPress={() => { void check(); }}
          style={({ pressed }) => [styles.button, {
            backgroundColor: pressed ? colors['action-hover'] : colors.action,
            opacity: pending ? 0.65 : 1
          }]}
        >
          <Text style={[styles.label, { color: colors['on-action'] }]}>Erneut prüfen</Text>
        </Pressable>}
      </View>
    </ScrollView>
  );
}

const { sm, md, lg } = tokens.space;
const styles = StyleSheet.create({
  page: { padding: md, gap: lg },
  brand: { fontSize: 28, fontWeight: '700' },
  card: { padding: md, gap: md, borderWidth: 1, borderRadius: md },
  title: { fontSize: 20, fontWeight: '600' },
  status: { fontSize: 16, padding: sm, borderRadius: sm, alignSelf: 'flex-start' },
  button: { minHeight: 48, padding: sm, justifyContent: 'center', borderRadius: sm },
  label: { fontSize: 16, textAlign: 'center', fontWeight: '600' }
});
