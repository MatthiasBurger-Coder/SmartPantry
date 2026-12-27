import { type ComponentRef, useEffect, useRef } from 'react';
import { Text, TextInput, useColorScheme, View } from 'react-native';
import { profileLabels, type AccountState, type ProfileField } from '@smartpantry/api';
import tokens from '@smartpantry/design-system/native';

type Props = {
  state: AccountState;
  edit: (field: ProfileField, value: string) => void;
};

export function ProfileFields({ state, edit }: Props) {
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const text = { color: c.text, fontSize: 16 };
  const { profile, busy, profileError, message } = state;
  const invalid = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (profileError && !busy) invalid.current?.focus();
  }, [profileError, busy]);
  if (!profile) return null;

  const field = (key: ProfileField, hint?: string) => {
    const label = profileLabels[key];
    const error = key === profileError;
    return <View style={{ gap: 6 }}>
      <Text style={text}>{label}</Text>
      {hint && <Text style={text}>{hint}</Text>}
      <TextInput ref={error ? invalid : undefined} accessibilityLabel={label}
        accessibilityHint={error ? message : hint} value={profile[key]} editable={!busy}
        autoCapitalize={key === 'countryCode' ? 'characters' : 'words'} autoComplete="off"
        autoCorrect={false} keyboardType={key === 'phoneNumber' ? 'phone-pad' : 'default'}
        onChangeText={value => edit(key, value)}
        style={{ ...text, borderWidth: 1, borderColor: error ? c['error-text'] : c.action,
          borderRadius: 8, minHeight: 48, padding: 12 }} />
      {error && <Text accessibilityLiveRegion="assertive" style={{ ...text, color: c['error-text'] }}>
        {message}
      </Text>}
    </View>;
  };

  return <>
    <Text style={text}>E-Mail-Adresse (nicht änderbar){'\n'}{profile.email}</Text>
    {field('displayName', 'Pflichtfeld')}
    {field('firstName')}
    {field('lastName')}
    {field('phoneNumber', 'Mit + und Ländervorwahl, ohne Leerzeichen')}
    <Text accessibilityRole="header" style={{ ...text, fontSize: 20, fontWeight: '600' }}>Anschrift</Text>
    <Text style={text}>Die Anschrift ist freiwillig. Wenn du sie angibst, fülle alle Felder bis auf den Adresszusatz aus.</Text>
    {field('street')}
    {field('houseNumber')}
    {field('addressAddition')}
    {field('postalCode')}
    {field('city')}
    {field('countryCode', 'Zwei Buchstaben, zum Beispiel DE')}
  </>;
}
