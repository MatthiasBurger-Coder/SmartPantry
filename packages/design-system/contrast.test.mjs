import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const colors = new Map([...css.matchAll(/--sp-([\w-]+):\s*([^;]+);/g)]
  .map(([, name, value]) => [name, value.match(/#[\da-f]+/gi)]));

function luminance(name, theme) {
  const values = colors.get(name);
  assert.ok(values, `Farbe fehlt: ${name}`);
  const hex = values[theme] ?? values[0];
  assert.match(hex, /^#([\da-f]{3}|[\da-f]{6})$/i);
  const rgb = hex.length === 4 ? hex.slice(1).replace(/./g, '$&$&') : hex.slice(1);
  const [r, g, b] = rgb.match(/../g).map(channel => {
    const n = parseInt(channel, 16) / 255;
    return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

for (const [theme, label] of ['hell', 'dunkel'].entries()) {
  test(`Textkontrast im Farbschema ${label}`, () => {
    for (const [text, background] of [
      ['text', 'background'], ['text', 'surface'], ['text', 'active'],
      ['on-action', 'action'], ['on-action', 'action-hover'],
      ['action', 'surface'], ['action', 'active'],
      ['on-pending', 'pending'], ['on-pending', 'pending-selected'],
      ['success-text', 'success-bg'], ['error-text', 'error-bg']
    ]) {
      const a = luminance(text, theme);
      const b = luminance(background, theme);
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      assert.ok(ratio >= 4.5, `${text} auf ${background}: ${ratio.toFixed(2)}`);
    }
  });
}

test('native Farb- und Abstandswerte folgen den Design-Tokens', () => {
  const native = JSON.parse(readFileSync(new URL('./native.json', import.meta.url), 'utf8'));
  for (const [theme, palette] of [native.light, native.dark].entries()) {
    for (const [name, hex] of Object.entries(palette)) {
      const pair = colors.get(name);
      assert.equal(hex, pair[theme] ?? pair[0], name);
    }
  }
  for (const [name, dp] of Object.entries(native.space)) {
    const rem = css.match(new RegExp(`--sp-space-${name}: ([.0-9]+)rem`))[1];
    assert.equal(dp, Number(rem) * 16, name);
  }
});
