// Ausnahmen nur nach Prüfung des konkreten Elements und mit Begründung eintragen.
const exceptions = [];

export function findings(theme, state, violations, baseline = exceptions) {
  return violations.flatMap(({ id, impact, nodes }) => nodes.map(node => {
    const severity = node.impact ?? impact;
    const reason = baseline.find(entry => entry.theme === theme && entry.state === state &&
      entry.id === id && entry.impact === severity &&
      JSON.stringify(entry.target) === JSON.stringify(node.target))?.reason?.trim();
    return { theme, state, id, impact: severity, target: node.target,
      baseline: reason ? 'known' : 'new', reason,
      blocks: !reason && ['critical', 'serious'].includes(severity) };
  }));
}
