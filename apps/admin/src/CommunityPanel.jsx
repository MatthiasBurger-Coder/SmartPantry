import React, { useEffect, useRef, useState } from 'react';
import { HouseholdDetails } from './HouseholdDetails';
import { ShoppingLists } from './ShoppingLists';

export function CommunityPanel({ page, model, title, onSharedList, view, selectList }) {
  const household = page === 'household';
  const [data, setData] = useState(undefined);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(page === 'list-add');
  const [saving, setSaving] = useState(false);
  const intention = useRef(null);

  useEffect(() => {
    let active = true;
    setData(undefined);
    setError('');
    const request = household ? model.getHousehold() : model.getPrivateItems();
    request.then(value => {
      if (active) setData(value);
    }).catch(() => {
      if (active) setError('Die Daten konnten nicht geladen werden.');
    });
    return () => { active = false; };
  }, [model, household, attempt]);

  function finishCreation() {
    setCreating(false);
    if (page === 'list-add') selectList(false);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = fields.get('name').trim();
    if (!name || (!household && !fields.get('unit').trim())) {
      setError('Bitte fülle die Pflichtfelder aus.');
      return;
    }
    if ([...name].length > 120 || (!household && ([...fields.get('unit').trim()].length > 32 ||
        [...fields.get('privateNote')].length > 1000))) {
      setError('Bitte kürze die Eingabe. Namen dürfen bis zu 120, Einheiten bis zu 32 und Notizen bis zu 1000 Zeichen enthalten.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      intention.current ??= household ? model.householdCreation(name) : model.privateItemCreation({
        name, quantity: Number(fields.get('quantity')), unit: fields.get('unit').trim(),
        privateNote: fields.get('privateNote').trim() || null
      });
      const saved = await intention.current();
      setData(current => household ? saved : [...current, saved]);
      intention.current = null;
      finishCreation();
      if (form.isConnected) title.current.focus();
      form.reset();
    } catch (reason) {
      setError(reason instanceof TypeError || reason?.name === 'AbortError'
        ? 'Die Antwort fehlt. Du kannst dieselben Angaben erneut senden.'
        : reason?.message || 'Speichern fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    intention.current = null;
    finishCreation();
    setError('');
    title.current.focus();
  }

  if (household && data) return <section className="account profile community-panel household-page">
    <header className="household-crumb"><span>Haushalt</span><span aria-hidden="true">/</span>
      <span aria-current="page">{data.name}</span></header>
    <HouseholdDetails key={data.id} household={data} model={model} title={title} onChanged={setData}
      onLeft={() => setData(null)} onSharedList={onSharedList}
      onReload={() => setAttempt(n => n + 1)} />
  </section>;

  return <section className="account profile community-panel">
    <div className="sp-card">
      <h1 tabIndex={-1} ref={title}>{household ? 'Haushalt' : 'Meine Einkaufsliste'}</h1>
      {error && <p role="alert">{error}</p>}
      {data === undefined && !error && <p role="status">Wird geladen …</p>}
      {data !== undefined && (household ? (
        <p>Du gehörst noch keinem Haushalt an.</p>
      ) : !creating && <ShoppingLists model={model} items={data} setItems={setData}
        showShared={view.shared} selectedHome={view.home} selectList={selectList} onCreate={() => setCreating(true)} />)}
      {data !== undefined && (!household || data === null) && (creating ?
        <form onSubmit={save} onChange={() => { intention.current = null; setError(''); }}>
          <fieldset disabled={saving}>
            <legend>{household ? 'Haushalt gründen' : 'Privaten Artikel hinzufügen'}</legend>
            <label>{household ? 'Haushaltsname' : 'Artikelname'}
              <input className="sp-input" name="name" required autoFocus />
            </label>
            {!household && <>
              <label>Menge<input className="sp-input" name="quantity" type="number" min="0.001"
                max="999999999.999" step="0.001" defaultValue="1" required /></label>
              <label>Einheit<input className="sp-input" name="unit" required /></label>
              <label>Private Notiz (optional)<textarea className="sp-input" name="privateNote" /></label>
            </>}
            <div className="profile-actions">
              <button className="sp-button" type="submit">{household ? 'Gründen' : 'Hinzufügen'}</button>
              <button className="sp-button sp-button--secondary" type="button" onClick={cancel}>Abbrechen</button>
            </div>
          </fieldset>
        </form> : household && <button className="sp-button" type="button" onClick={() => setCreating(true)}>
          Haushalt gründen
        </button>)}
      {((household && data !== undefined && !creating) || error) && <button className="sp-button sp-button--secondary" type="button"
        disabled={saving} onClick={() => { cancel(); setAttempt(n => n + 1); }}>{household ? 'Neu laden' : 'Erneut versuchen'}</button>}
    </div>
  </section>;
}
