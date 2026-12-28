// Eine leere Eingabe ist eine ausstehende Entscheidung. Null gibt eine bestätigte Abhakung frei.
export function purchaseDecision(trip, values) {
  const items = [];
  for (const line of trip.items) {
    const raw = values[trip.id + '/' + line.itemId] ?? '';
    if (!/^\d+(?:[.,]\d{1,3})?$/.test(raw)) return null;
    const quantity = Number(raw.replace(',', '.'));
    if (quantity > line.quantity) return null;
    items.push({itemId: line.itemId, quantity});
  }
  return {tripId: trip.id, version: trip.version, items};
}

export function purchaseNotice(kind) {
  switch (kind) {
    case 'PURCHASE_BOUGHT': return 'Die abgehakten Mengen deines Einkaufs wurden als gekauft bestätigt.';
    case 'PURCHASE_RELEASED': return 'Die abgehakten Mengen deines Einkaufs wurden wieder freigegeben.';
    case 'PURCHASE_PARTLY_BOUGHT': return 'Ein Teil deines Einkaufs wurde als gekauft bestätigt. Die übrigen Mengen wurden freigegeben.';
    default: return null;
  }
}
