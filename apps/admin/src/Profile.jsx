import React, { useEffect, useRef } from 'react';
import { profileLabels } from '@smartpantry/api';

export function Profile({ state, model }) {
  const { profile, busy, profileError, reloadProfile } = state;
  const invalid = useRef(null);
  const reload = useRef(null);
  useEffect(() => {
    if (!busy) (invalid.current ?? reload.current)?.focus();
  }, [busy, profileError, reloadProfile]);

  function field(key, options = {}) {
    const error = key === profileError;
    return <div>
      <label htmlFor={key}>{profileLabels[key]}</label>
      <input id={key} className="sp-input" autoComplete="off" disabled={busy || reloadProfile}
        ref={error ? invalid : null} aria-invalid={error}
        aria-describedby={error ? 'account-message' : undefined}
        value={profile[key]} onChange={event => model.editProfile(key, event.target.value)}
        {...options} />
      {error && <div id="account-message" role="alert">{state.message}</div>}
    </div>;
  }

  return <>
    {!profile && busy && <div role="status">Profil wird geladen …</div>}
    {profile && <>
      <div className="profile-grid">
        {field('displayName', { required: true })}
        <label>E-Mail-Adresse (schreibgeschützt)
          <input className="sp-input" type="email" value={profile.email} readOnly />
        </label>
      </div>
      <section>
        <h2>Kontaktdaten (freiwillig)</h2>
        <div className="profile-grid">
          {field('firstName')}{field('lastName')}
          {field('phoneNumber', { type: 'tel', placeholder: '+4915123456789' })}
        </div>
      </section>
      <section>
        <h2>Anschrift (freiwillig)</h2>
        <p>Bitte vollständig ausfüllen oder leer lassen. Der Adresszusatz ist optional.</p>
        <div className="profile-grid">
          {field('street')}{field('houseNumber')}
          {field('postalCode')}{field('city')}
          {field('countryCode', { placeholder: 'z. B. DE' })}{field('addressAddition')}
        </div>
        <button type="button" className="sp-button sp-button--secondary"
          disabled={busy || reloadProfile} onClick={() => model.act('removeAddress')}>Anschrift entfernen</button>
      </section>
    </>}
    <div className="profile-actions">
      {reloadProfile ? <button type="button" className="sp-button" ref={reload}
        disabled={busy} onClick={() => model.act('profile')}>Profil neu laden</button>
        : profile && <button className="sp-button" type="submit" disabled={busy}>Speichern</button>}
      <button type="button" className="sp-button sp-button--secondary"
        disabled={busy} onClick={() => model.act('cancelProfile')}>Abbrechen</button>
      <button type="button" className="sp-button sp-button--secondary"
        onClick={() => model.act('logout')}>Abmelden</button>
    </div>
  </>;
}
