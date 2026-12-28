import { useEffect, useRef, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { invitationAppUrl, invitationTokenFromPath, type createAccount, type Dissolution, type HouseholdDetails,
  type Invitation, type InvitationResult } from '@smartpantry/api';
import { Action, Entry, useCommunityColors } from './CommunityControls';
import { purchaseDecision, type PurchaseDecision, type ShoppingTrip } from '@smartpantry/api';
import { HouseholdBadge, HouseholdButton, HouseholdCard } from './HouseholdControls';
import { Icon } from './Icon';
import { PurchaseReview } from './PurchaseReview';

type Model = ReturnType<typeof createAccount>;
type Props = { model: Model; refresh: () => void };
type Confirmation = { kind: 'member' | 'invitation'; label: string; submit: () => Promise<unknown> };

export function HouseholdManagement({ model, refresh }: Props) {
  const c = useCommunityColors();
  const [details, setDetails] = useState<HouseholdDetails>();
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [nameEditor, setNameEditor] = useState<'common' | 'alias'>();
  const [link, setLink] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<Confirmation>();
  const [dissolution, setDissolution] = useState<Dissolution>();
  const [departed,setDeparted] = useState<ShoppingTrip[]>();
  const [amounts,setAmounts] = useState<Record<string,string>>({});
  const marked = (dissolution?.trips ?? []).filter(trip => trip.items.length);
  const decisions = marked.map(trip => purchaseDecision(trip,amounts));
  const form = (trip: ShoppingTrip) => <PurchaseReview key={trip.id} trip={trip} values={amounts} setValues={setAmounts} disabled={busy} />;
  const active = useRef(false);
  const locked = useRef(false);
  const intent = useRef<(() => Promise<InvitationResult>) | null>(null);

  async function load() {
    const home = await model.getHouseholdMembers();
    const open = home.role === 'ADMIN' ? await model.getInvitations() : [];
    if (!active.current) return;
    setDetails(home);
    setName(home.name);
    setAlias(home.personalName ?? '');
    setInvitations(open);
  }
  useEffect(() => {
    active.current = true;
    load().catch(() => { if (active.current) setMessage('Haushaltsverwaltung konnte nicht geladen werden.'); });
    return () => { active.current = false; };
  }, [model]);

  async function run(work: () => Promise<unknown>, reload = true) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setConfirm(undefined);
    setMessage('');
    try {
      await work();
      if (reload && active.current) await load();
    } catch (error) {
      if (active.current) setMessage(error instanceof Error ? error.message : 'Änderung konnte nicht bestätigt werden.');
    } finally {
      locked.current = false;
      if (active.current) setBusy(false);
    }
  }
  function resetEditor() {
    intent.current = null;
    setEditing('');
    setInviteOpen(false);
    setEmail('');
  }
  async function invite() {
    intent.current ??= editing ? model.updateInvitation(editing, email.trim()) : model.invitationCreation(email.trim());
    const result = await intent.current();
    if (!active.current) return;
    resetEditor();
    if ('linkPath' in result) {
      const token = invitationTokenFromPath(result.linkPath);
      if (!token) throw new Error('Der Dienst hat keinen gültigen Einladungslink geliefert.');
      const base = process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '');
      const valid = base && (/^https:\/\/[^/\\?#@\s]+$/.test(base) ||
        /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(base));
      setLink(valid ? base + result.linkPath : invitationAppUrl(token));
    } else {
      setLink('');
      setMessage('Die Einladung ist offen. Um einen neuen Link zu erhalten, ersetze sie über „Bearbeiten“.');
    }
  }
  const action = (label: string, press: () => void, disabled = false) =>
    <Action label={label} press={press} disabled={busy || disabled} />;
  const caption = (value: string) => <Text style={{ color: c.text }}>{value}</Text>;

  function newInvitation() {
    resetEditor(); setLink(''); setInviteOpen(true);
  }
  function nameRow(kind: 'common' | 'alias', label: string, value: string | null, editable: boolean) {
    const common = kind === 'common';
    if (nameEditor === kind) return <View style={{ gap: 6 }}>
      <Entry autoFocus label={label} value={common ? name : alias} change={common ? setName : setAlias} disabled={busy} />
      {action(common ? 'Gemeinsamen Namen speichern' : 'Persönlichen Namen speichern', () => void run(async () => {
        if (common) await model.updateHouseholdName(name.trim()); else await model.updateHouseholdAlias(alias.trim() || null);
        setNameEditor(undefined); refresh();
      }, false), common && !name.trim())}
      {action('Abbrechen', () => setNameEditor(undefined))}
    </View>;
    return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopColor: c.border, borderTopWidth: 1, paddingTop: 6 }}>
      <View style={{ flex: 1 }}>{caption(label)}<Text style={{ color: c.text, fontWeight: '600' }}>{value || 'Nicht festgelegt'}</Text></View>
      {editable && <HouseholdButton icon="pencil" label={common ? 'Gemeinsamen Namen ändern' : 'Persönlichen Namen ändern'} shortLabel="Ändern"
        disabled={busy || !!nameEditor} press={() => { (common ? setName : setAlias)(value ?? ''); setNameEditor(kind); }} />}
    </View>;
  }
  const confirmation = confirm && <View style={{ backgroundColor: c['error-bg'], padding: 10, borderRadius: 8 }}>
    {caption(confirm.label)}{action('Bestätigen', () => void run(confirm.submit))}{action('Abbrechen', () => setConfirm(undefined))}
  </View>;
  return <View style={{ gap: 12 }}>
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>{message}</Text>}
    {details && <>
      <HouseholdCard title={'Mitglieder (' + details.members.length + ')'} action={details.role === 'ADMIN' &&
        <HouseholdButton label="Mitglied einladen" shortLabel="Einladen" icon="plus" disabled={busy} press={newInvitation} />}>
        {details.members.map(member => <View key={member.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
          borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 8, gap: 7 }}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 34, height: 34,
            alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: c.background }}>
            <Text style={{ color: c.text }}>{Array.from(member.displayName.trim())[0]}</Text></View>
          <View style={{ flexGrow: 1, flexShrink: 1 }}><Text style={{ color: c.text, fontWeight: '600' }}>{member.displayName}</Text>
            {member.id === details.membershipId && caption('Du')}</View>
          <HouseholdBadge label={member.role === 'ADMIN' ? 'Admin' : 'Mitglied'} />
          {details.role === 'ADMIN' && member.role !== 'ADMIN' &&
            <HouseholdButton icon="trash" label={member.displayName + ' entfernen'} shortLabel="Entfernen" disabled={busy}
              press={() => setConfirm({ kind: 'member', label: member.displayName + ' aus dem Haushalt entfernen? Eigene offene Anteile werden einmal privat übernommen. Abgehakte Mengen bleiben im Korb zur Prüfung.',
                submit: () => {setDeparted(undefined); return model.removeHouseholdMember(member.id);} })} />}
        </View>)}
        {details.role === 'MEMBER' && action('Haushalt verlassen', () => setConfirm({
        kind: 'member', label: 'Haushalt verlassen? Eigene offene Anteile werden einmal privat kopiert und bleiben beim Admin. Abgehakte Mengen bleiben im jeweiligen Korb.',
        submit: async () => { await model.leaveHousehold(details.membershipId); refresh(); }
      }))}
        {confirm?.kind === 'member' && confirmation}
      </HouseholdCard>
      {details.role === 'ADMIN' && <HouseholdCard title="Offene Einladungen">
        {invitations.length === 0 && !inviteOpen && <View style={{ backgroundColor: c.background, padding: 14, gap: 8, borderRadius: 8 }}>
          <Icon name="people" color={c.action} /><Text style={{ color: c.text, fontWeight: '600' }}>Keine offenen Einladungen</Text>
          {caption('Lade neue Mitglieder ein, um gemeinsam einzukaufen.')}
          <HouseholdButton label="Einladung anlegen" icon="plus" disabled={busy} press={newInvitation} />
        </View>}
        {inviteOpen && <>
        <Entry email autoFocus label="E-Mail-Adresse der eingeladenen Person" value={email} change={value => {
          setEmail(value); intent.current = null; setLink('');
        }} disabled={busy} />
        {action(editing ? 'Einladung ersetzen' : 'Einladung erstellen', () => void run(invite), !email.trim())}
        {action('Bearbeiten abbrechen', resetEditor)}</>}
        {!!link && action('Link teilen', () => void run(() => Share.share({ message: link }), false))}
        {invitations.map(inv => <View key={inv.id}>
          {caption(inv.email + ' · gültig bis ' + new Date(inv.expiresAt).toLocaleString('de-DE'))}
          {action('Einladung für ' + inv.email + ' bearbeiten', () => {
            setLink(''); setInviteOpen(true); setEditing(inv.id); setEmail(inv.email); intent.current = null;
          })}
          {action('Einladung für ' + inv.email + ' widerrufen', () => setConfirm({
            kind: 'invitation', label: 'Einladung für ' + inv.email + ' widerrufen?', submit: async () => {
              await model.revokeInvitation(inv.id); setLink(''); resetEditor();
            }
          }))}
        </View>)}
        {confirm?.kind === 'invitation' && confirmation}
      </HouseholdCard>}
      <HouseholdCard title="Haushaltsnamen">
        {nameRow('common', 'Gemeinsamer Name', details.name, details.role === 'ADMIN')}
        {nameRow('alias', 'Mein Name für diesen Haushalt', details.personalName, true)}
      </HouseholdCard>
      {details.role === 'ADMIN' && <>
        {!dissolution && <HouseholdCard title="Verwaltung">
          {action('Einkäufe ausgeschiedener Mitglieder prüfen', () => void run(async () => {
            setAmounts({}); setDeparted(await model.getPurchaseReviews());
          },false))}
          {departed && <View>{caption(departed.length ? 'Gib die tatsächlich gekaufte Menge an. Die übrigen Mengen bleiben offen.' : 'Keine ausstehenden Einkäufe.')}
            {departed.map(trip => <View key={trip.id}>{form(trip)}
              {action('Einkauf bestätigen', () => void run(async () => {
                const decision = purchaseDecision(trip,amounts);
                if (!decision) return;
                await model.resolvePurchase(decision);
                setDeparted(rows => rows?.filter(row => row.id !== trip.id)); setMessage('Einkauf geprüft.');
              },false), !purchaseDecision(trip,amounts))}
            </View>)}{action('Prüfung schließen', () => setDeparted(undefined))}</View>}
        </HouseholdCard>}
        <HouseholdCard title="Gefahrenzone" danger>
        {dissolution ? <View>
          {caption('„' + dissolution.name + '“ auflösen? Betroffene Mitglieder: ' + dissolution.memberCount +
            '. Eigene offene Anteile werden privat übernommen: ' + dissolution.personalItemCount +
            '. Einträge für alle entfallen: ' + dissolution.commonItemCount + '. Archiv und Einladungen werden gelöscht.')}
          {dissolution.reservationCount > 0 && caption('Gekaufte Mengen sind erledigt. Freigegebene persönliche Mengen gehen an die privaten Listen. Erst mit der Auflösung werden die Entscheidungen gespeichert.')}
          {(dissolution.trips ?? []).map(form)}
          {action('Auflösung bestätigen', () => void run(async () => {
              const reviewed = dissolution;
              setDissolution(undefined);
              if (decisions.length) await model.dissolveHousehold(reviewed,decisions.filter((d): d is PurchaseDecision => d !== null));
              else await model.dissolveHousehold(reviewed);
              refresh();
            }, false), decisions.includes(null) || (dissolution.reservationCount > 0 && !marked.length))}
          {action('Auflösung abbrechen', () => setDissolution(undefined))}
        </View> : <>
          {caption('Die gemeinsame Liste, das Haushaltsarchiv und offene Einladungen werden dauerhaft gelöscht.')}
          <HouseholdButton label="Haushalt auflösen" icon="warning" tone="danger" disabled={busy} press={() => void run(async () => {
          const value = await model.dissolutionPreview();
          if (active.current) {setAmounts({}); setDeparted(undefined); setDissolution(value);}
        }, false)} /></>}
        </HouseholdCard>
      </>}
    </>}
  </View>;
}
