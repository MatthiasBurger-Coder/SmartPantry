export const profileLabels = {
  displayName: 'Anzeigename', firstName: 'Vorname', lastName: 'Nachname', phoneNumber: 'Telefonnummer',
  street: 'Straße', houseNumber: 'Hausnummer', postalCode: 'Postleitzahl', city: 'Ort',
  countryCode: 'Ländercode', addressAddition: 'Adresszusatz'
};
const personal = ['displayName', 'firstName', 'lastName', 'phoneNumber'];
const required = ['street', 'houseNumber', 'postalCode', 'city', 'countryCode'];
const address = [...required, 'addressAddition'];
export const emptyAddress = Object.fromEntries(address.map(key => [key, '']));

export function draft(data) {
  if (!data.email || !data.displayName) throw Error();
  const result = { email: data.email };
  for (const key of personal) result[key] = data[key] ?? '';
  for (const key of address) result[key] = data.address?.[key] ?? '';
  return result;
}

export function invalid(path) {
  const field = path?.replace(/^address\./, '');
  if (!Object.hasOwn(profileLabels, field)) return { profileError: null, message: 'Bitte prüfe deine Angaben.' };
  const hint = field === 'phoneNumber' ? 'Internationale Nummer mit + und Ziffern eingeben.' :
    field === 'countryCode' ? 'Gültiges Länderkürzel eingeben, zum Beispiel DE.' : 'Bitte Eingabe prüfen.';
  return { profileError: field, message: profileLabels[field] + ': ' + hint };
}

export function changes(original, form) {
  const patch = {};
  if (!form.displayName.trim()) return invalid('displayName');
  for (const field of personal) {
    if (form[field] !== original[field]) patch[field] = form[field].trim() || null;
  }
  if (patch.phoneNumber && !/^\+[1-9][0-9]{1,14}$/.test(patch.phoneNumber)) return invalid('phoneNumber');
  if (address.some(key => form[key] !== original[key])) {
    patch.address = null;
    if (address.some(key => form[key].trim())) {
      for (const key of required) if (!form[key].trim()) return invalid(key);
      patch.address = Object.fromEntries(address.map(key => [key, form[key].trim() || null]));
      patch.address.countryCode = patch.address.countryCode.toUpperCase();
      if (!/^[A-Z]{2}$/.test(patch.address.countryCode)) return invalid('countryCode');
    }
  }
  return { patch };
}
