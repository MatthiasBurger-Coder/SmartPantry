import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput,
  useColorScheme, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import tokens from '@smartpantry/design-system/native';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';
import { Notifications } from './Notifications';

const cards = [
  { title: 'Einkaufsliste', icon: 'list', value: '14 Produkte', detail: '+3 neu heute', status: '7 erledigt · 14 offen' },
  { title: 'Kassenbons', icon: 'receipt', value: '12 Belege', detail: 'Zuletzt gestern hochgeladen', status: '142,30 € diesen Monat' },
  { title: 'Gemeinschaften', icon: 'people', value: '1 Aktiv', detail: 'Familie Alex (3 Mitglieder)', status: 'Zuletzt aktiv vor 2 Std.' },
  { title: 'Einstellungen', icon: 'settings', value: 'System bereit', detail: 'Benachrichtigungen aktiv', status: 'Profil & App konfiguriert' }
] as const;

const products = ['Milch (1 Liter) - Hinzugefügt heute', 'Brot (500 g) - Hinzugefügt heute', 'Äpfel (1 kg)', 'Eier (10er Pack)'] as const;
const receipts = [
  ['REWE', 'Gestern, 17:24 Uhr', '24,15 €', 12],
  ['ALDI Süd', '21. Okt, 11:15 Uhr', '18,30 €', 7],
  ['EDEKA', '18. Okt, 14:02 Uhr', '32,85 €', 15],
  ['Lidl', '14. Okt, 09:40 Uhr', '12,10 €', 4]
] as const;

const paths = {
  home: 'M3 10 12 2l9 8v11H3Z M9 21V12h6v9',
  cart: 'M1 3h3l3 13h12l3-10H5 M10 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0 M20 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  list: 'M8 4H5Q3 4 3 6v14q0 2 2 2h14q2 0 2-2V6q0-2-2-2h-3 M8 2h8v4H8Z M8 13l3 3 5-6',
  receipt: 'M4 2l4 2 4-2 4 2 4-2v20l-4-2-4 2-4-2-4 2Z M8 9h8 M8 13h6',
  people: 'M15 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 21q0-7 9-7t8 7 M18 3q6 4 0 8 M20 15q3 1 3 6',
  settings: 'M10 2h4l1 3 3 1 2-1 2 4-2 2v3l2 2-2 3-3-1-2 1-1 3h-4l-1-3-3-1-2 1-2-3 2-2v-3L2 9l2-4 3 1 2-1Z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  upload: 'M12 16V2m-6 6 6-6 6 6 M2 15v4q0 2 2 2h16q2 0 2-2v-4',
  plus: 'M4 12h16 M12 4v16',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  bell: 'M4 17q2-3 2-8a6 6 0 0 1 12 0q0 5 2 8Z M10 20q2 3 4 0'
};


function Icon({ name, color }: { name: keyof typeof paths; color: string }) {
  return <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
    <Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

type FocusTarget = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];
type Props = {
  displayName: string;
  busy: boolean;
  message?: string;
  onProfile: () => void;
  onLogout: () => void;
  community?: CommunityModel;
};

const navigation = [{ title: 'Übersicht', icon: 'home' } as const, ...cards.slice(0, 3)];
const searchLabel = 'Suche in Einkaufsliste & Kassenbons';

function covered(hidden: boolean) {
  return {
    importantForAccessibility: hidden ? 'no-hide-descendants' as const : 'auto' as const,
    pointerEvents: hidden ? 'none' as const : 'auto' as const
  };
}

export function Dashboard({ displayName, busy, message, onProfile, onLogout, community }: Props) {
  const c = tokens[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 * fontScale;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [checked, setChecked] = useState<boolean[]>(products.map(() => false));
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const communityOpen = community && (notice === 'Gemeinschaften' || notice === 'Einkaufsliste' ||
    notice === 'Artikel hinzufügen' || notice === 'Gemeinschaftsliste' || notice === 'Benachrichtigungen');
  const targets = useRef(new Map<string, FocusTarget>());
  const trigger = useRef('');
  const nextFocus = useRef('');
  const register = (key: string) => (node: FocusTarget | null) => {
    if (node) targets.current.set(key, node);
    else targets.current.delete(key);
  };

  function show(title: string, from = title) {
    return () => {
      trigger.current = from;
      nextFocus.current = 'notice';
      setNotice(title);
    };
  }

  function dismiss() {
    if (notice) {
      nextFocus.current = trigger.current;
      setNotice(null);
    } else {
      nextFocus.current = 'avatar';
      setMenu(false);
    }
    return true;
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const node = targets.current.get(nextFocus.current);
      if (node) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
    });
    const back = (menu || notice) && !communityOpen ? BackHandler.addEventListener('hardwareBackPress', dismiss) : null;
    return () => {
      cancelAnimationFrame(frame);
      back?.remove();
    };
  }, [menu, notice, communityOpen]);

  const text = { color: c.text, fontSize: 15 };
  const accent = { color: c.action, fontWeight: '700' as const };
  const heading = { ...text, fontSize: 18, fontWeight: '700' as const };
  const panel = { backgroundColor: c.surface, borderRadius: 16, padding: 14, gap: 8,
    borderWidth: 1, borderColor: c.border, elevation: 1 };
  const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 };
  const touch = { minHeight: 48, minWidth: 48, justifyContent: 'center' as const };
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase();

  function action(label: string, icon: keyof typeof paths, primary = false) {
    const color = primary ? c['on-action'] : c.action;
    return <Pressable ref={register(label)} accessibilityRole="button" onPress={show(label)}
      style={[row, touch, { flexGrow: 1, flexBasis: compact ? 'auto' : 0, borderRadius: 12, padding: 8,
        backgroundColor: primary ? c.action : c.surface, borderColor: c.action, borderWidth: 1 }]}>
      <Icon name={icon} color={color} />
      <Text style={{ color, fontWeight: '600', flexShrink: 1 }}>{label}</Text>
    </Pressable>;
  }

  function link(label: string, destination: string, more = false) {
    return <Pressable ref={register(label)} accessibilityRole="button" onPress={show(destination, label)}
      style={[row, touch]}>
      {more && <Icon name="plus" color={c.action} />}
      <Text style={[text, accent, { flexShrink: 1 }]}>{label}</Text>
      {!more && <Icon name="arrow" color={c.action} />}
    </Pressable>;
  }

  if (community && communityOpen) {
    if (notice === 'Benachrichtigungen') return <Notifications model={community} close={dismiss}
      openSharedList={() => {nextFocus.current = 'notice'; setNotice('Gemeinschaftsliste');}}
      headingRef={register('notice')} />;
    return <CommunityScreen key={notice} model={community} household={notice === 'Gemeinschaften'}
      initialShared={notice === 'Gemeinschaftsliste'}
      close={dismiss} headingRef={register('notice')} />;
  }

  return <>
    <View style={{ flex: 1 }} {...covered(menu || !!notice)}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}>
        <View style={row}>
          <Text style={[accent, { fontSize: 22, flex: 1 }]}>SmartPantry</Text>
          <Pressable ref={register('Benachrichtigungen')} accessibilityRole="button"
            accessibilityLabel="Benachrichtigungen" onPress={show('Benachrichtigungen')}
            style={[touch, { alignItems: 'center' }]}>
            <Icon name="bell" color={c.action} />
          </Pressable>
          <Pressable ref={register('avatar')} accessibilityRole="button" accessibilityLabel="Benutzerkonto"
            onPress={() => { nextFocus.current = 'account'; setMenu(true); }}
            style={[touch, { borderRadius: 24, backgroundColor: c['success-bg'], padding: 6 }]}>
            <Text style={[accent, { textAlign: 'center' }]}>{initials}</Text>
          </Pressable>
        </View>
        <Text style={{ alignSelf: 'flex-start', color: c['on-pending'], backgroundColor: c.pending,
          paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, fontWeight: '600' }}>Premium</Text>
        <Text accessibilityRole="header" style={[accent, { fontSize: 25 }]}>Guten Morgen, {displayName}!</Text>
        <Text style={text}>{community ? 'Die Vorschauen zeigen Beispieldaten.' : 'Das ist deine Übersicht für heute.'}</Text>
        {!!message && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
        <View style={[row, { backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 12 }]}>
          <Icon name="search" color={c.action} />
          <TextInput ref={register('Suche')} accessibilityLabel={searchLabel} accessibilityRole="search"
            returnKeyType="search" placeholder={searchLabel + '…'} placeholderTextColor={c.text}
            onSubmitEditing={show('Suche')} style={[text, touch, { flex: 1 }]} />
        </View>
        <View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>
          {action('Bon hochladen', 'upload', true)}
          {action('Artikel hinzufügen', 'plus')}
        </View>
        {[cards.slice(0, 2), cards.slice(2)].map(pair =>
          <View key={pair[0].title} style={{ flexDirection: compact ? 'column' : 'row', gap: 12 }}>
            {pair.map(({ title, value, icon, detail, status }) => {
              const label = icon === 'settings' ? 'Einstellungen (Config)' : title;
              return <Pressable key={title} ref={register(label)} accessibilityRole="button"
                onPress={show(title, label)} style={[panel, touch, !compact && { flex: 1 }]}>
                <Icon name={icon} color={c.action} />
                <Text style={[text, { fontWeight: '600' }]}>{label}</Text>
                <Text style={[accent, { fontSize: 20 }]}>{value}</Text>
                <Text style={[text, { flexGrow: 1 }]}>{detail}</Text>
                <Text style={{ color: c.text, borderTopColor: c.border, borderTopWidth: 1, paddingTop: 8 }}>{status}</Text>
              </Pressable>;
            })}
          </View>)}
        <View style={panel}>
          <Text accessibilityRole="header" style={heading}>Einkaufsliste (Vorschau)</Text>
          {products.map((product, index) =>
            <Pressable key={product} accessibilityRole="checkbox" accessibilityLabel={product}
              accessibilityState={{ checked: checked[index] }} style={[row, touch]}
              onPress={() => setChecked(values => values.map((value, i) => index === i ? !value : value))}>
              <Text style={[accent, { fontSize: 23 }]}>{checked[index] ? '☑' : '☐'}</Text>
              <Text style={[text, { flex: 1 }]}>{product}</Text>
            </Pressable>)}
          {link('10 weitere Artikel auf der Liste', 'Einkaufsliste', true)}
          {link('Zur Einkaufsliste', 'Einkaufsliste')}
        </View>
        <View style={panel}>
          <Text accessibilityRole="header" style={heading}>Kassenbons (Letzte Belege)</Text>
          {receipts.map(([store, date, total, count]) =>
            <Pressable key={store} ref={register(store)} accessibilityRole="button" onPress={show(store)}
              style={[row, touch, { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border }]}>
              <View style={{ flex: 3 }}>
                <Text style={[text, { fontWeight: '700' }]}>{store}</Text>
                <Text style={{ color: c.text }}>{date}</Text>
              </View>
              <View style={{ flex: 2, alignItems: 'flex-end' }}>
                <Text style={[text, { fontWeight: '700' }]}>{total}</Text>
                <Text style={{ color: c.text }}>({count} Artikel)</Text>
              </View>
            </Pressable>)}
          {link('Alle Kassenbons', 'Kassenbons')}
        </View>
      </ScrollView>
      <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
        {navigation.map(({ title, icon }) => {
          const home = icon === 'home';
          const color = home ? c.action : c.text;
          return <Pressable key={title} ref={register('nav-' + title)} accessibilityRole="button"
            accessibilityState={{ selected: home }} onPress={home ? () => scroll.current?.scrollTo({ y: 0 }) : show(title, 'nav-' + title)}
            style={[touch, { flex: 1, alignItems: 'center', paddingVertical: 8, gap: 4,
              backgroundColor: home ? c['success-bg'] : c.surface }]}>
            <Icon name={icon === 'list' ? 'cart' : icon} color={color} />
            <Text style={{ color, textAlign: 'center', fontSize: 12, fontWeight: '600' }}>{title}</Text>
          </Pressable>;
        })}
      </View>
    </View>
    {menu && <View style={styles.overlay} {...covered(!!notice)}>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={panel}>
        <Text ref={register('account')} accessibilityRole="header" style={heading}>{displayName}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onProfile} style={touch}>
          <Text style={[text, accent]}>Mein Profil</Text>
        </Pressable>
        <Pressable ref={register('Einstellungen')} accessibilityRole="button" onPress={show('Einstellungen')} style={touch}>
          <Text style={[text, accent]}>Einstellungen</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onLogout} style={touch}>
          <Text style={[text, accent]}>Abmelden</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={touch} onPress={dismiss}>
          <Text style={text}>Schließen</Text>
        </Pressable>
      </ScrollView>
    </View>}
    {notice && <View style={styles.overlay}>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={panel}>
        <Text ref={register('notice')} accessibilityRole="header" style={heading}>{notice}</Text>
        <Text accessibilityLiveRegion="polite" style={text}>Diese Funktion ist in der Demo noch nicht verfügbar.</Text>
        <Pressable accessibilityRole="button" style={touch} onPress={dismiss}>
          <Text style={[text, accent]}>Schließen</Text>
        </Pressable>
      </ScrollView>
    </View>}
  </>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#001c16aa', justifyContent: 'center', padding: 24 }
});
