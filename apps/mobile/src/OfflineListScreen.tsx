import { useState, useSyncExternalStore } from 'react';
import { ScrollView, Text, View, useColorScheme } from 'react-native';
import type { OfflineShopping } from './OfflineShopping';
import { ShoppingPositions } from './ShoppingPositions';
import { ShoppingTrips } from './ShoppingTrips';
import { ShoppingCache } from './ShoppingCache';
import { Action, useCommunityColors } from './CommunityControls';

export function ShoppingSyncNotice({cache}: {cache: OfflineShopping}) {
  const view = useSyncExternalStore(cache.subscribe, cache.snapshot);
  const dark = useColorScheme() === 'dark';
  const [feedback, setFeedback] = useState('');
  return <View style={{gap: 5}}>
    {view.rejected.map(event => <View key={event.eventId}><Text accessibilityLiveRegion="polite" style={{color: dark ? '#9BCDFF' : '#004C87'}}>
      {'Konflikt · Der Serverstand wurde übernommen. Verworfener Wert: ' + event.value + '. Du kannst den Wert erneut bearbeiten.'}
    </Text><Action label={'Erneut anwenden · ' + event.value} press={() => {
      setFeedback('');
      void cache.field(event.field,event.targetId,event.value).catch(error => setFeedback(error.message));
    }} /></View>)}
    {!!feedback && <Text accessibilityRole="alert" style={{color: dark ? '#9BCDFF' : '#004C87'}}>{feedback}</Text>}
  </View>;
}
export function OfflineListScreen({cache, close, logout, reconnect}: {
  cache: OfflineShopping; close?: () => void; logout?: () => void; reconnect?: () => void
}) {
  const view = useSyncExternalStore(cache.subscribe, cache.snapshot);
  const colors = useCommunityColors();
  const text={color:colors.text};
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:20,gap:10}}>
    <Text accessibilityRole="header" style={{...text,fontSize:24}}>Gemeinschaftsliste</Text>
    {!!view.name && <Text style={text}>{view.name}</Text>}
    {view.offline && <Text accessibilityLiveRegion="polite" style={text}>Offline · Letzte synchronisierte Liste</Text>}
    <ShoppingSyncNotice cache={cache} />
    {view.revoked && <Text style={text}>{view.notice}</Text>}
    {view.home && <ShoppingCache.Provider value={cache}>
      <ShoppingTrips model={cache.model} home={view.home} positions={view.positions}
        refreshItems={async()=>{if (reconnect) reconnect(); else await cache.open(view.home);}}>
        {(trips,pick,locked)=><ShoppingPositions model={cache.model} home={view.home} admin={view.admin}
          positions={view.positions} trips={trips} pick={pick} locked={locked} title={view.name}
          refresh={()=>void cache.open(view.home)} />}
      </ShoppingTrips>
    </ShoppingCache.Provider>}
    {close && <Action label="Zur Übersicht" press={close} />}
    {logout && <Action label="Abmelden" press={logout} />}
  </ScrollView>;
}
