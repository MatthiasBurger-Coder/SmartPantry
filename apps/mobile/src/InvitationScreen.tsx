import { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, Text } from 'react-native';
import type { createAccount } from '@smartpantry/api';
import { Action, useCommunityColors } from './CommunityControls';

type Props = { model: ReturnType<typeof createAccount>; token: string; close: () => void };
export function InvitationScreen({ model, token, close }: Props) {
  const c = useCommunityColors();
  const [preview, setPreview] = useState<{ householdName: string; inviterDisplayName: string }>();
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [accepted, setAccepted] = useState(false);
  const [reload, setReload] = useState(0);
  const submitting = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    setPreview(undefined);
    setMessage('');
    setLoading(true);
    const request = token ? model.previewInvitation(token) : Promise.reject(new Error('Ungültiger Einladungslink.'));
    request.then(value => { if (active) setPreview(value); })
      .catch(error => { if (active) setMessage(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; mounted.current = false; };
  }, [model, token, reload]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!submitting.current) close();
      return true;
    });
    return () => back.remove();
  }, [close]);
  async function accept() {
    if (!preview || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      const home = await model.acceptInvitation(token);
      if (mounted.current) {
        setAccepted(true);
        setPreview(undefined);
        setMessage('Du gehörst jetzt zum Haushalt „' + home.name + '“.');
      }
    } catch (error) {
      if (mounted.current) setMessage(error instanceof Error ? error.message : 'Beitritt konnte nicht bestätigt werden.');
    } finally {
      submitting.current = false;
      if (mounted.current) setLoading(false);
    }
  }
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 10 }}>
    <Text accessibilityRole="header" style={{ fontSize: 24, color: c.text }}>Einladung zum Haushalt</Text>
    {preview && <Text style={{ color: c.text }}>{preview.inviterDisplayName} lädt dich in „{preview.householdName}“ ein.</Text>}
    {loading && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>Bitte warten …</Text>}
    {!!message && <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>{message}</Text>}
    {preview && <Action label="Beitreten" press={accept} disabled={loading} />}
    {!accepted && !preview && !!token && !!message &&
      <Action label="Erneut prüfen" press={() => setReload(value => value + 1)} disabled={loading} />}
    <Action label={preview ? 'Ablehnen' : 'Zur Übersicht'} press={close} disabled={submitting.current} />
  </ScrollView>;
}
