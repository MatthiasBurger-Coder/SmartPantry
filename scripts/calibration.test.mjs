import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('QA-42 · veraltete Daten ausschließen, niedrige Werte nur ausweisen', () => {
  const output = execFileSync('python3', ['-B', '-c', `
from scripts.calibrate import display
display({'Android': {'revision':'old','duration':1,'data':{'lines':[7,7]}},
         'Backend': {'revision':'new','duration':2,'data':{'lines':[1,4]}}}, 'new')
`], { encoding: 'utf8' });
  assert.match(output, /Android .*fehlt\/veraltet/);
  assert.doesNotMatch(output, /7\/7/);
  assert.match(output, /Backend .*1\/4 \(25.0%\).*k. A./);
});
