import { Text, View } from 'react-native';
import type { Dispatch, SetStateAction } from 'react';
import type { ShoppingTrip } from '@smartpantry/api';
import { Action, Entry, useCommunityColors } from './CommunityControls';

type Props = {trip: ShoppingTrip; values: Record<string,string>;
  setValues: Dispatch<SetStateAction<Record<string,string>>>; disabled: boolean};

export function PurchaseReview({trip,values,setValues,disabled}: Props) {
  const c = useCommunityColors();
  function preset(bought: boolean) {
    setValues(current => ({...current, ...Object.fromEntries(trip.items.map(line =>
      [trip.id + '/' + line.itemId,String(bought ? line.quantity : 0)]))}));
  }
  return <View style={{gap:8}}>
    <Text accessibilityRole="header" style={{color:c.text}}>Einkauf von {trip.shopperName}</Text>
    {!trip.items.length ? <Text style={{color:c.text}}>Der Korb ist leer.</Text> : <>
      {trip.items.map(line => {
        const key = trip.id + '/' + line.itemId;
        return <Entry key={key} decimal disabled={disabled}
          label={'Gekaufte Menge · ' + line.name + ' für ' + (line.ownerName ?? 'alle') + ' · abgehakt ' + line.quantity + ' ' + line.unit}
          value={values[key] ?? ''} change={value => setValues(current => ({...current,[key]:value}))} />;
      })}
      <Action label="Alles gekauft" press={() => preset(true)} disabled={disabled} />
      <Action label="Alle Haken freigeben" press={() => preset(false)} disabled={disabled} />
    </>}
  </View>;
}
