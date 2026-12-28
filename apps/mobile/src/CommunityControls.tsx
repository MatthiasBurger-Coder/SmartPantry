import { Pressable, Text, TextInput, useColorScheme, View } from 'react-native';
import tokens from '@smartpantry/design-system/native';

export function useCommunityColors() {
  return tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

export function Action({ label, press, disabled = false }: { label: string; press: () => void; disabled?: boolean }) {
  const c = useCommunityColors();
  return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
    onPress={press} style={{ minHeight: 48, justifyContent: 'center', opacity: disabled ? 0.6 : 1 }}>
    <Text style={{ color: c.action, fontSize: 16, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

export function Entry({ label, value, change, disabled = false, email = false, decimal = false, autoFocus = false }: {
  label: string; value: string; change: (value: string) => void; disabled?: boolean; email?: boolean; decimal?: boolean; autoFocus?: boolean
}) {
  const c = useCommunityColors();
  return <View style={{ gap: 4 }}>
    <Text style={{ color: c.text }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={change} editable={!disabled} autoFocus={autoFocus}
      keyboardType={decimal ? 'decimal-pad' : email ? 'email-address' : 'default'} autoCapitalize={email ? 'none' : 'sentences'}
      style={{ color: c.text, borderColor: c.border, borderWidth: 1, borderRadius: 8, minHeight: 48, padding: 10 }} />
  </View>;
}
