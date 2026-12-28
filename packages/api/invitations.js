// Der geheime Linkbestandteil bleibt im Fragment und gelangt nur im JSON-Body zum Dienst.
export function invitationTokenFromPath(path) {
  return /^\/invite#([A-Za-z0-9_-]{43})$/.exec(path)?.[1] ?? null;
}

export function invitationAppUrl(token) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Ungültiger Einladungslink.');
  return 'smartpantry://invite#' + token;
}
