import { observeOverview } from '@smartpantry/design-system/overview';
export { overviewCards } from '@smartpantry/design-system/overview';
import {useEffect, useState} from 'react';
import type { DashboardOverview } from '@smartpantry/api';
import type { CommunityModel } from './CommunityScreen';

export function useOverview(model?: CommunityModel) {
  const [data,setData] = useState<DashboardOverview | null>();
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    setData(undefined);
    if (model) return observeOverview(model, setData);
  }, [model, attempt]);
  return { data, retry: () => setAttempt(n => n + 1) };
}
