import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput,
  useColorScheme, useWindowDimensions, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import tokens from '@smartpantry/design-system/native';
import { CommunityScreen, type CommunityModel } from './CommunityScreen';
import { listLabel } from '@smartpantry/design-system/overview';
import { overviewCards, useOverview } from './useOverview';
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
  const dark = useColorScheme() === 'dark';
  const c = tokens[dark ? 'dark' : 'light'];
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 360 * fontScale;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [checked, setChecked] = useState<boolean[]>(products.map(() => false));
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const communityOpen = community && (notice === 'Gemeinschaften' || notice === 'Einkaufsliste' ||
    notice === 'Artikel hinzufügen' || notice === 'Gemeinschaftsliste' || notice === 'Benachrichtigungen');
  const {data,retry} = useOverview(communityOpen ? undefined : community);
  const tiles = community ? overviewCards(data,dark) : cards;
  const shopping = data?.shopping;
  const more = shopping ? shopping.total-shopping.preview.length : 0;
  const targets = useRef(new Map<string, FocusTarget>());
  const trigger = useRef('');
  const returnToHousehold = useRef(false);
  const nextFocus = useRef('');
  const register = (key: string) => (node: FocusTarget | null) => {
    if (node) targets.current.set(key, node);
    else targets.current.delete(key);
  };

  function show(title: string, from = title) {
    return () => {
      returnToHousehold.current = false;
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

  function action(label: string, icon: IconName, primary = false) {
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

  function tabs(current: string) {
    return (
      <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
        {navigation.map(({ title, icon }) => {
          const selected = title === current;
          const color = selected ? c.action : c.text;
          return <Pressable key={title} ref={register('nav-' + title)} accessibilityRole="button"
            accessibilityState={{ selected }} onPress={title === 'Übersicht' ? (communityOpen ? dismiss : () => scroll.current?.scrollTo({ y: 0 })) : show(title, 'nav-' + title)}
            style={[touch, { flex: 1, alignItems: 'center', paddingVertical: 8, gap: 4,
              backgroundColor: selected ? c['success-bg'] : c.surface }]}>
            <Icon name={icon === 'list' ? 'cart' : icon} color={color} />
            <Text style={{ color, textAlign: 'center', fontSize: 12, fontWeight: '600' }}>{title}</Text>
          </Pressable>;
        })}
      </View>
    );
  }

  if (community && communityOpen) {
    if (notice === 'Benachrichtigungen') return <Notifications model={community} close={dismiss}
      openSharedList={() => {nextFocus.current = 'notice'; setNotice('Gemeinschaftsliste');}}
      headingRef={register('notice')} />;
    return <><CommunityScreen key={notice} model={community} household={notice === 'Gemeinschaften'}
      initialShared={notice === 'Gemeinschaftsliste'} openSharedList={() => {
        returnToHousehold.current = true;
        nextFocus.current = 'notice';
        setNotice('Gemeinschaftsliste');
      }} onBack={notice === 'Gemeinschaftsliste' && returnToHousehold.current ? show('Gemeinschaften', 'nav-Gemeinschaften') : dismiss}
      profileInitials={initials} openProfile={onProfile} openNotifications={show('Benachrichtigungen')}
      close={dismiss} headingRef={register('notice')} />
      {tabs(notice === 'Gemeinschaften' ? 'Gemeinschaften' : 'Einkaufsliste')}</>;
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
        {!community && <Text style={{ alignSelf: 'flex-start', color: c['on-pending'], backgroundColor: c.pending,
          paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, fontWeight: '600' }}>Premium</Text>}
        <Text accessibilityRole="header" style={[accent, { fontSize: 25 }]}>Guten Morgen, {displayName}!</Text>
        {!community && <Text style={text}>Das ist deine Übersicht für heute.</Text>}
        {data === null && <View>
          <Text accessibilityLiveRegion="polite" style={text}>Übersicht konnte nicht geladen werden.</Text>
          <Pressable accessibilityRole="button" onPress={retry} style={touch}><Text style={accent}>Erneut versuchen</Text></Pressable>
        </View>}
        {!!message && <Text accessibilityLiveRegion="polite" style={text}>{message}</Text>}
        {!community && <View style={[row, { backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 12 }]}>
          <Icon name="search" color={c.action} />
          <TextInput ref={register('Suche')} accessibilityLabel={searchLabel} accessibilityRole="search"
            returnKeyType="search" placeholder={searchLabel + '…'} placeholderTextColor={c.text}
            onSubmitEditing={show('Suche')} style={[text, touch, { flex: 1 }]} />
        </View>}
        <View style={{ flexDirection: compact ? 'column' : 'row', gap: 10 }}>
          {!community && action('Bon hochladen', 'upload', true)}
          {action('Artikel hinzufügen', 'plus', !!community)}
        </View>
        {community && <View style={panel}>
          <Pressable ref={register('Einkaufsliste')} accessibilityRole="button"
            onPress={show('Einkaufsliste')} style={[touch, { gap: 5 }]}>
            <View style={row}>
              <Icon name="list" color={c.action} />
              <Text style={[heading, { flexShrink: 1 }]}>Einkaufsliste</Text>
            </View>
            <View style={[row, { flexWrap: 'wrap' }]}>
              <Text style={[accent, { fontSize: 20 }]}>{tiles[0].value}</Text>
              {!!tiles[0].detail && <Text style={text}>{tiles[0].detail}</Text>}
            </View>
            {!!tiles[0].status && <Text style={text}>{tiles[0].status}</Text>}
          </Pressable>
          {shopping?.total === 0 && <Text style={text}>Deine private Liste ist leer.</Text>}
          {shopping?.preview.map(item => <View key={item.id}
            style={[row, { borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }]}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[text, { fontWeight: '600' }]}>{item.name}</Text>
              <Text style={{ color: item.shared ? c.action : c.text }}>{listLabel(item.shared)}</Text>
            </View>
            <Text style={[accent, { flexShrink: 1 }]}>{item.quantity.toLocaleString('de-DE')} {item.unit}</Text>
          </View>)}
          {more > 0 && link(more + (more === 1 ? ' weiterer Artikel' : ' weitere Artikel'), 'Einkaufsliste', true)}
          {link('Zur Einkaufsliste', 'Einkaufsliste')}
        </View>}
        {(community ? [tiles.slice(2), tiles.slice(1, 2)] : [tiles.slice(0, 2), tiles.slice(2)]).map(pair =>
          <View key={pair[0].title} style={{ flexDirection: compact ? 'column' : 'row', gap: 12 }}>
            {pair.map(({ title, value, icon, detail, status }) => {
              const label = !community && icon === 'settings' ? 'Einstellungen (Config)' : title;
              return <Pressable key={title} ref={register(label)} accessibilityRole="button"
                onPress={show(title, label)} style={[panel, touch, !compact && { flex: 1 }]}>
                <Icon name={icon} color={c.action} />
                <Text style={[text, { fontWeight: '600' }]}>{label}</Text>
                <Text style={[accent, { fontSize: 20 }]}>{value}</Text>
                {!!detail && <Text style={[text, { flexGrow: 1 }]}>{detail}</Text>}
                {!!status && <Text style={{ color: c.text, borderTopColor: c.border, borderTopWidth: 1, paddingTop: 8 }}>{status}</Text>}
              </Pressable>;
            })}
          </View>)}
        {!community && <>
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
        </>}
      </ScrollView>
      {tabs('Übersicht')}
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
        {community && notice === 'Einstellungen' ? <>
          <Text style={text}>{dark ? 'Dunkles Design' : 'Helles Design'} · Systemeinstellung</Text>
          <Pressable accessibilityRole="button" onPress={onProfile} style={touch}><Text style={accent}>Mein Profil</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => {setMenu(false); show('Benachrichtigungen')();}} style={touch}>
            <Text style={accent}>Benachrichtigungen</Text>
          </Pressable>
        </> : <Text accessibilityLiveRegion="polite" style={text}>{community
          ? 'Kassenbons können noch nicht erfasst werden.' : 'Diese Funktion ist in der Demo noch nicht verfügbar.'}</Text>}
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
