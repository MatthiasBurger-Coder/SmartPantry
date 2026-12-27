import { test, expect } from '@playwright/test';
import { findings } from './accessibility.mjs';

test('QA-33 · nur neue schwerwiegende und kritische Befunde sperren', () => {
  const cases = ['minor', 'moderate', 'serious', 'critical'].map(impact => ({
    id: 'button-name', impact, nodes: [{ target: ['button'] }]
  }));
  const report = findings('dark', 'error', cases);
  expect(report.map(item => item.blocks)).toEqual([false, false, true, true]);
  expect(report.every(item => item.baseline === 'new')).toBe(true);
});

test('QA-33 · geprüfte Ausnahme gilt nur für denselben Befund', () => {
  const exception = { id: 'button-name', impact: 'serious', state: 'error',
    theme: 'dark', target: ['#first'], reason: 'Synthetische Ausnahme' };
  const cases = [{ id: exception.id, impact: exception.impact,
    nodes: [{ target: ['#first'] }, { target: ['#second'] }] }];
  const scan = (theme, state) => findings(theme, state, cases, [exception]);
  expect(scan('dark', 'error')[0]).toMatchObject({ baseline: 'known', reason: exception.reason, blocks: false });
  expect(scan('dark', 'error')[1].blocks).toBe(true);
  expect(scan('dark', 'success')[0].blocks).toBe(true);
  expect(scan('light', 'error')[0].blocks).toBe(true);
});
