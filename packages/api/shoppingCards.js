// Die API liefert den Gesamtbedarf einschließlich der bereits reservierten Mengen.
const units = value => Math.round(value * 1000);

export function shoppingCards(positions, trips, query, filter) {
  const personal = new Map();
  const reserved = new Map();
  const baskets = [];
  for (const trip of trips) for (const line of trip.items) {
    reserved.set(line.itemId, (reserved.get(line.itemId) ?? 0) + units(line.quantity));
  }
  const needle = query.trim().toLocaleLowerCase('de-DE');
  const cards = [];
  for (const position of positions) {
    let total = 0, matches = !filter;
    const shares = position.shares.map(row => {
      const key = row.recipient === 'ALL' ? 'ALL' : row.membershipId;
      if (key && key !== 'ALL') personal.set(key, row.ownerName);
      if (filter === key) matches = true;
      const open = Math.max(0, units(row.quantity) - (reserved.get(row.id) ?? 0));
      total += open;
      return { ...row, open: open / 1000 };
    });
    if (matches && position.name.toLocaleLowerCase('de-DE').includes(needle)) {
      if (total) cards.push({ ...position, shares, open: total / 1000, checked: false });
      for (const trip of trips) {
        const lines = trip.items.filter(line => shares.some(row => row.id === line.itemId));
        if (lines.length) baskets.push({ position, trip, lines,
          quantity: lines.reduce((sum,line) => sum + units(line.quantity),0) / 1000 });
      }
    }
  }
  const filters = [['', 'Alle (' + positions.length + ')']];
  const names = [...personal.values()];
  for (const [id, name] of personal) {
    const suffix = names.indexOf(name) === names.lastIndexOf(name) ? '' : ' · ' + id.slice(0, 6);
    filters.push([id, 'Für ' + name + suffix]);
  }
  filters.push(['ALL', 'Für alle']);
  return { cards, filters, baskets };
}

export function stepQuantity(open, delta) {
  return Math.max(0, units(open) + delta * 1000) / 1000;
}

export function takeCard(card) {
  return { positionId: card.id, expected: card.shares.filter(row => row.open > 0)
    .map(row => ({itemId:row.id, quantity:row.open})) };
}

export function correctCard(basket, corrected) {
  return { positionId:basket.position.id, tripId:basket.trip.id,
    expected:basket.lines.map(({itemId,quantity}) => ({itemId,quantity})),
    corrected:corrected ?? basket.lines.map(({itemId}) => ({itemId,quantity:0})) };
}
