import React from 'react';

export function PurchaseReview({ trip, values, setValues, disabled }) {
  function preset(bought) {
    setValues(current => ({...current, ...Object.fromEntries(trip.items.map(line =>
      [trip.id + '/' + line.itemId, String(bought ? line.quantity : 0)]))}));
  }
  return <fieldset disabled={disabled}>
    <legend>Einkauf von {trip.shopperName}</legend>
    {!trip.items.length ? <p>Der Korb ist leer.</p> : <>
      {trip.items.map(line => {
        const key = trip.id + '/' + line.itemId;
        return <label key={key}>Gekaufte Menge · {line.name} für {line.ownerName ?? 'alle'} · abgehakt {line.quantity} {line.unit}
          <input className="sp-input" type="text" inputMode="decimal" value={values[key] ?? ''}
            onChange={event => {const value = event.target.value; setValues(current => ({...current,[key]:value}));}} />
        </label>;
      })}
      <button type="button" onClick={() => preset(true)}>Alles gekauft</button>
      <button type="button" onClick={() => preset(false)}>Alle Haken freigeben</button>
    </>}
  </fieldset>;
}
