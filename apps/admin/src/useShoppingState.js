import { useEffect, useRef, useState } from 'react';

// Ein Stand enthält Liste und Körbe. Die Revision gilt nur für dieselbe Mitgliedschaft.
export function useShoppingState(model, home, denied) {
  const [state, setState] = useState(null);
  const [offline, setOffline] = useState(false);
  const live = useRef(null);
  useEffect(() => {
    setState(null);
    setOffline(false);
    if (!home) return;
    let active = true, current, timer, generation = 0;
    function lost() {
      generation++;
      setOffline(true);
      schedule(2500, true);
    }
    function schedule(delay, force = false) {
      clearTimeout(timer);
      if (active) timer = setTimeout(() => check(force), delay);
    }
    function stop() {
      active = false;
      clearTimeout(timer);
      setState(null);
      denied();
    }
    async function check(force = false) {
      if (!active) return;
      clearTimeout(timer);
      const ticket = ++generation;
      if (!navigator.onLine) return lost();
      try {
        if (!force && current) {
          const hint = await model.shoppingRevision(home,current.membershipId);
          if (!active || ticket !== generation) return;
          if (hint.revision === current.revision) return schedule(850);
        }
        const data = await model.getShoppingSyncState(home);
        if (!active || ticket !== generation) return;
        if (current && data.membershipId !== current.membershipId) return stop();
        const editContext = {membershipId:data.membershipId, versions:data.versions,
          serverTime:data.serverTime, receivedAt:Date.now()};
        current = {...data, positions:data.positions.map(row => ({...row,editContext}))};
        setState(current);
        setOffline(false);
        schedule(850);
      } catch (reason) {
        if (!active || ticket !== generation) return;
        if ([403,404].includes(reason.status)) stop();
        else lost();
      }
    }
    function reconnect() { setOffline(true); void check(true); }
    live.current = {refresh:() => check(true),lost,stop};
    window.addEventListener('offline',lost);
    window.addEventListener('online',reconnect);
    void check(true);
    return () => {
      active = false;
      live.current = null;
      clearTimeout(timer);
      window.removeEventListener('offline',lost);
      window.removeEventListener('online',reconnect);
    };
  },[model,home]);
  return {state,offline,reload:() => live.current?.refresh(),failed:reason => {
    if (reason.code === 'CONNECTION_UNCONFIRMED') live.current?.lost();
    else if ([403,404,409].includes(reason.status)) return live.current?.refresh();
  }};
}
