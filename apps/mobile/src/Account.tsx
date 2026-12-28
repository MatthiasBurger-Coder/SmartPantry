import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Linking, Pressable, ScrollView, Text, TextInput, useColorScheme, View } from 'react-native';
import { addNetworkStateListener } from 'expo-network';
import { randomUUID } from 'expo-crypto';
import * as secure from 'expo-secure-store';
import tokens from '@smartpantry/design-system/native';
import { createAccount, invitationTokenFromPath } from '@smartpantry/api';
import { InvitationScreen } from './InvitationScreen';
import { Dashboard } from './Dashboard';
import { ProfileFields } from './ProfileFields';
import { OfflineShopping } from './OfflineShopping';
import { ShoppingCache, cartStorage } from './ShoppingCache';
import { OfflineListScreen } from './OfflineListScreen';

const storage = { get: secure.getItemAsync, set: secure.setItemAsync, remove: secure.deleteItemAsync };
const titles = { login: 'Anmelden', register: 'Konto erstellen', verify: 'E-Mail bestätigen',
  profile: 'Mein Profil', pending: 'Abmeldung ausstehend', checking: 'Sitzung wird geprüft …' };

export function Account({ request, diagnose }: { request: typeof fetch; diagnose: () => void }) {
  const [{ model, shopping }] = useState(() => {
    const model = createAccount({ request, android: true, uuid: randomUUID, storage,
      onBackendContact: () => { void shopping.retryIfNeeded().catch(() => {}); },
      onHouseholdExit: () => { void shopping.clear(true).catch(() => {}); } });
    const shopping = new OfflineShopping(model, cartStorage(), randomUUID);
    return { model, shopping };
  });
  const s = useSyncExternalStore(model.subscribe, model.snapshot);
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [now, time] = useState(Date.now);
  const [invitation, setInvitation] = useState<string | null>(null);
  const [unverifiedPending, setUnverifiedPending] = useState(false);
  const [continueList, setContinueList] = useState(false);
  const connected = useRef(true);
  useEffect(() => {
    let active = true;
    setUnverifiedPending(false);
    if (s.localSessionUnconfirmed && !s.busy && !s.email) void shopping.restoreLocal().then(async restored => {
      if (!restored && active) setUnverifiedPending(await shopping.pendingWithoutSession());
    }).catch(() => {});
    return () => { active = false; };
  }, [s.localSessionUnconfirmed, s.busy, s.email, shopping]);
  useEffect(() => {
    let active = true;
    let received = false;
    function open(url?: string | null) {
      if (!active || !url || !/^smartpantry:\/\/invite(?:[#/?]|$)/.test(url)) return;
      setInvitation(invitationTokenFromPath('/' + url.slice('smartpantry://'.length)) ?? '');
    }
    const listener = Linking.addEventListener('url', event => { received = true; open(event.url); });
    Linking.getInitialURL().then(url => { if (!received) open(url); }).catch(() => {});
    return () => { active = false; listener.remove(); };
  }, []);
  useEffect(() => {
    const visibility = AppState.addEventListener('change', status => {
      void model.act(status === 'active' ? 'foreground' : 'background');
    });
    if (AppState.currentState === 'background') void model.act('background');
    void model.act('start');
    const listener = addNetworkStateListener(network => {
      const current = model.snapshot();
      if (network.isConnected !== undefined) connected.current = network.isConnected;
      if (network.isConnected && current.screen === 'pending') void model.act('logout');
      if (network.isConnected && current.screen === 'login' && current.localSessionUnconfirmed && !current.email)
        void model.act('start');
      if (network.isConnected && current.screen === 'offlineShopping') void model.act('start');
      if (network.isConnected !== undefined) void shopping.connectivity(network.isConnected).catch(() => {});
    });
    return () => {
      listener.remove();
      visibility.remove();
      model.dispose();
    };
  }, [model, shopping]);
  useEffect(() => {
    if (s.screen === 'offlineShopping') {
      setContinueList(true);
      const retry = setInterval(() => { if (connected.current) void model.act('start'); }, 15000);
      return () => clearInterval(retry);
    }
    if (s.screen === 'pending' || (s.screen === 'login' && !s.localSessionUnconfirmed)) setContinueList(false);
    if (s.screen === 'pending') { void shopping.clear().catch(() => {}); return; }
    if (s.screen !== 'account') { shopping.suspend(); return; }
    void shopping.open().catch(() => {});
    const retry = setInterval(() => {
      void shopping.retryIfNeeded().catch(() => {});
    }, 15000);
    return () => { clearInterval(retry); shopping.suspend(); };
  }, [s.screen, s.localSessionUnconfirmed, shopping, model]);
  useEffect(() => {
    if (now >= Math.max(s.retryAt, s.resendAt) && s.screen !== 'pending') return;
    const timer = setTimeout(() => {
      time(Date.now());
      if (s.screen === 'pending') void model.act('logout');
    }, s.screen === 'pending' ? 10000 : 1000);
    return () => clearTimeout(timer);
  }, [now, s.retryAt, s.resendAt, s.screen, model]);

  const profile = s.screen === 'profile';
  const saving = profile && s.busy && !!s.profile;
  useEffect(() => {
    if (!profile) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) void model.act('cancelProfile');
      return true;
    });
    return () => back.remove();
  }, [model, profile, saving]);

  if (s.screen === 'offlineShopping' || (s.screen === 'account' && continueList)) {
    return <OfflineListScreen cache={shopping} logout={() => void model.act('logout')}
      reconnect={s.screen === 'offlineShopping' ? () => void model.act('start') : undefined}
      close={s.screen === 'account' ? () => setContinueList(false) : undefined} />;
  }
  if (s.screen === 'account') {
    if (invitation !== null) return <InvitationScreen key={invitation} token={invitation} model={model}
      close={() => setInvitation(null)} />;
    return <ShoppingCache.Provider value={shopping}>
      <Dashboard displayName={s.name} busy={s.busy} message={s.message} community={model}
        onProfile={() => void model.act('profile')} onLogout={() => void model.act('logout')} />
    </ShoppingCache.Provider>;
  }

  const text = { color: c.text, fontSize: 16 };
  const button = (label: string, action: Parameters<typeof model.act>[0], primary = false, until = 0) => {
    const left = Math.ceil((until - now) / 1000);
    const disabled = action === 'cancelProfile' ? saving : (s.busy && !(profile && action === 'logout')) || left > 0;
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      onPress={() => void model.act(action)}
      style={{ minHeight: 48, justifyContent: 'center', backgroundColor: primary ? c.action : c.surface,
        borderRadius: 10, opacity: disabled ? 0.65 : 1 }}>
      <Text style={{ ...text, textAlign: 'center', fontWeight: '600', color: primary ? c['on-action'] : c.action }}>
        {label}{left > 0 ? ' (' + left + ' s)' : ''}
      </Text>
    </Pressable>;
  };
  const field = (key: 'email' | 'displayName' | 'password' | 'code', label: string) =>
    <View style={{ gap: 6 }}><Text style={text}>{label}</Text>
      <TextInput accessibilityLabel={label} value={s[key]} editable={!s.busy}
        autoCapitalize="none" autoCorrect={false} autoComplete="off" secureTextEntry={key === 'password'}
        keyboardType={key === 'code' ? 'number-pad' : key === 'email' ? 'email-address' : 'default'}
        onChangeText={value => model.edit(key, value)}
        style={{ ...text, borderWidth: 1, borderColor: c.action, borderRadius: 8, minHeight: 48, padding: 12 }} />
    </View>;
  const register = s.screen === 'register';
  const verify = s.screen === 'verify';
  const login = s.screen === 'login';
  return <ScrollView key={s.screen} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
    <Text style={{ fontSize: 25, fontWeight: '700', color: c.action }}>SmartPantry</Text>
    <View style={{ backgroundColor: c.surface, padding: 18, borderRadius: 18, gap: 14 }}>
      <Text accessibilityRole="header" style={{ ...text, fontSize: 23, fontWeight: '700' }}>{titles[s.screen]}</Text>
      {s.message && !s.profileError && <Text accessibilityLiveRegion="polite" style={text}>{s.message}</Text>}
      {login && s.localSessionUnconfirmed && !s.email && unverifiedPending && <Text accessibilityLiveRegion="polite" style={text}>
        Auf diesem Gerät warten Einkaufsänderungen auf den Abgleich. Details werden nach der Sitzungsprüfung angezeigt.
      </Text>}
      {login && s.localSessionUnconfirmed && !s.email && button('Sitzung erneut prüfen', 'start')}
      {invitation !== null && (login || register || verify) && <>
        <Text style={text}>Melde dich mit der eingeladenen E-Mail-Adresse an. Danach kannst du über den Beitritt entscheiden.</Text>
        <Pressable accessibilityRole="button" onPress={() => setInvitation(null)} style={{ minHeight: 48, justifyContent: 'center' }}>
          <Text style={{ color: c.action }}>Einladung verwerfen</Text>
        </Pressable>
      </>}
      {register && field('displayName', 'Anzeigename')}
      {(login || register || verify) && field('email', 'E-Mail-Adresse')}
      {(login || register) && field('password', 'Passwort')}
      {register && <Text style={text}>15 bis 256 Zeichen</Text>}
      {register && (s.terms ? <>
        <Text style={text}>Bedingungen · {s.terms.version}{'\n'}{s.terms.text}</Text>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: s.consent }}
          onPress={() => model.edit('consent', !s.consent)} style={{ minHeight: 48, justifyContent: 'center' }}>
          <Text style={text}>{s.consent ? '☑' : '☐'} Ich stimme den Bedingungen zu.</Text>
        </Pressable>
      </> : button('Bedingungen laden', 'register'))}
      {verify && <><Text style={text}>Der Code gilt 15 Minuten. Nach 60 Sekunden kannst du einen neuen anfordern.</Text>
        {field('code', 'Bestätigungscode')}</>}
      {(login || verify || (register && s.terms)) && button(titles[s.screen], 'submit', true, s.retryAt)}
      {verify && button('Neuen Code anfordern', 'resend', false, s.resendAt)}
      {login && button('Konto erstellen', 'register')}
      {login && button('E-Mail bestätigen', 'verify')}
      {(verify || register) && button('Zur Anmeldung', 'login')}
      {profile && <>
        {s.busy && <Text accessibilityLiveRegion="polite" style={text}>
          {saving ? 'Profil wird gespeichert …' : 'Profil wird geladen …'}
        </Text>}
        {s.profile && !s.reloadProfile && <>
          <ProfileFields state={s} edit={model.editProfile} />
          {button('Anschrift entfernen', 'removeAddress')}
          {button('Speichern', 'saveProfile', true)}
        </>}
        {s.reloadProfile && button('Neu laden', 'profile', true)}
        {button('Abbrechen', 'cancelProfile')}
      </>}
      {profile && button('Abmelden', 'logout')}
      {s.screen === 'pending' && button('Abmeldung wiederholen', 'logout', true)}
    </View>
    {login && <Pressable accessibilityRole="button" disabled={s.busy} onPress={diagnose} style={{ padding: 14 }}>
      <Text style={{ ...text, textAlign: 'center' }}>Verbindung prüfen</Text></Pressable>}
  </ScrollView>;
}
