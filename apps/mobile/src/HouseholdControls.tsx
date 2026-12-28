import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useCommunityColors } from './CommunityControls';
import { Icon, type IconName } from './Icon';

export function HouseholdButton({ label, shortLabel, icon, press, disabled = false, tone = 'normal' }: {
  label: string; shortLabel?: string; icon: IconName; press: () => void; disabled?: boolean;
  tone?: 'normal' | 'primary' | 'danger';
}) {
  const c = useCommunityColors();
  const primary = tone === 'primary';
  const color = primary ? c['on-action'] : tone === 'danger' ? c['error-text'] : c.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={press} style={({ pressed }) => ({
      minHeight: 48, minWidth: 48, maxWidth: '100%', flexDirection: 'row', gap: 7,
      alignItems: 'center', justifyContent: 'center', borderRadius: 8, paddingHorizontal: 10,
      borderWidth: 1, borderColor: primary ? c.action : tone === 'danger' ? color : c.border,
      backgroundColor: primary ? c.action : c.surface, opacity: disabled ? 0.55 : pressed ? 0.8 : 1
    })}>
    <Icon name={icon} color={color} /><Text style={{ color, fontWeight: '600', flexShrink: 1 }}>{shortLabel ?? label}</Text>
  </Pressable>;
}

export function HouseholdCard({ title, children, action, danger = false }: {
  title: string; children: ReactNode; action?: ReactNode; danger?: boolean;
}) {
  const c = useCommunityColors();
  return <View style={{ padding: 14, gap: 10, borderWidth: 1, borderRadius: 12,
    borderColor: danger ? c['error-text'] : c.border, backgroundColor: danger ? c['error-bg'] : c.surface }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      {danger && <Icon name="warning" color={c['error-text']} />}
      <Text accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1, fontSize: 17,
        color: danger ? c['error-text'] : c.text, fontWeight: '700' }}>{title}</Text>{action}
    </View>{children}
  </View>;
}

export function HouseholdBadge({ label }: { label: string }) {
  const c = useCommunityColors();
  return <View style={{ alignSelf: 'flex-start', borderRadius: 12, paddingVertical: 2, paddingHorizontal: 8, backgroundColor: c['success-bg'] }}>
    <Text style={{ color: c['success-text'], fontSize: 13, fontWeight: '600' }}>{label}</Text>
  </View>;
}
