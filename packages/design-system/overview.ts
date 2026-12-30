import type { DashboardOverview } from '@smartpantry/api';

type Source = { getOverview(): Promise<DashboardOverview> };

export function observeOverview(model: Source, update: (data: DashboardOverview | null) => void) {
  let active = true;
  let timer: ReturnType<typeof setTimeout>;
  const reload = async () => {
    try {
      const next = await model.getOverview();
      if (active) update(next);
    } catch {
      if (active) update(null);
    }
    if (active) timer = setTimeout(reload, 10000);
  };
  void reload();
  return () => {
    active = false;
    clearTimeout(timer);
  };
}

export function overviewCards(view: DashboardOverview | null | undefined, dark: boolean) {
  const pending = view === null ? 'Nicht verfügbar' : 'Wird geladen …';
  const shopping = view?.shopping;
  const home = view?.household;
  return [
    {title:'Einkaufsliste', icon:'list',
      value:shopping ? shopping.total + (shopping.total===1 ? ' Produkt' : ' Produkte') : pending,
      detail:shopping ? '+' + shopping.today + ' neu heute' : '',
      status:shopping ? (shopping.total-shopping.shared) + ' privat · ' + shopping.shared + ' geteilt' : ''},
    {title:'Kassenbons', icon:'receipt', value:'Noch nicht verfügbar', detail:'', status:''},
    {title:'Gemeinschaften', icon:'people', value:view ? home?.name ?? 'Kein Haushalt' : pending,
      detail:home ? home.members + (home.members===1 ? ' Mitglied' : ' Mitglieder') : '',
      status:home ? (home.role==='ADMIN' ? 'Rolle: Admin' : 'Rolle: Mitglied') : view ? 'Haushalt gründen' : ''},
    {title:'Einstellungen', icon:'settings', value:dark ? 'Dunkles Design' : 'Helles Design',
      detail:view ? view.notifications + (view.notifications===1 ? ' Hinweis' : ' Hinweise') : pending,
      status:'Mein Profil'}
  ] as const;
}

export function listLabel(shared: boolean) {
  if (typeof shared !== 'boolean') return 'Liste unbekannt';
  return shared ? 'Gemeinschaftsliste' : 'Private Liste';
}
