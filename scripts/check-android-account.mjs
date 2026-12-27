import { createServer, connect } from 'node:net';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';

const app = process.env.SP_ANDROID_PACKAGE || 'de.smartpantry.mobile';
const serial = process.env.ANDROID_SERIAL;
assert.match(serial ?? '', /^emulator-\d+$/);
assert.match(app, /^de\.smartpantry\.mobile(\.sprint5)?$/);
const cross = process.argv.includes('--cross');
const email = 'a' + randomUUID().slice(0, 8) + '@example.invalid';
const password = randomUUID().replaceAll('-', '');
const endpoint = 'http://127.0.0.1:25173';
const mail = 'http://127.0.0.1:28025/api/v1/';
const bridge = process.env.SP_TEST_PORT || '38080';

function adb(...args) {
  return execFileSync(process.env.ADB || 'adb', ['-s',serial,...args], { encoding: 'utf8', timeout: 20000 });
}
function start() {
  adb('shell','am','start','-S','-n', app + '/de.smartpantry.mobile.MainActivity');
}
async function find(label, role) {
  for (let i=0; i<11; i++) {
    await pause(350);
    const xml = adb('exec-out','uiautomator','dump','/dev/tty');
    if (!xml.includes('<node ')) continue;
    for (const match of xml.matchAll(/<node [^>]+>/g)) {
      const row = match[0];
      if (!row.includes('package="' + app + '"') || (role && !row.includes('widget.' + role + '"'))) continue;
      if (!(row.includes('content-desc="' + label + '"') || row.includes('text="' + label))) continue;
      const [x,y,right,bottom] = row.match(/bounds="([^"]+)"/)[1].match(/\d+/g).map(Number);
      return [Math.floor((x+right)/2),Math.floor((y+bottom)/2)];
    }
    if (i===1 || i===3) {
      const [w,h] = adb('shell','wm','size').trim().match(/(\d+)x(\d+)$/).slice(1).map(Number);
      const points = [w/2,h*.75,w/2,h*.25].map(Math.round);
      adb('shell','input','swipe',...(i===1 ? points : points.slice(2).concat(points.slice(0,2))),'300');
    }
  }
  throw Error('Ansicht fehlt: ' + label);
}
async function tap(label, role = 'Button') {
  adb('shell','input','tap',...await find(label, role));
}
async function fill(label, value) {
  await tap(label, 'EditText');
  await pause(450);
  if (!/^[a-zA-Z0-9@.]+$/.test(value)) throw Error('Unerwartete Testeingabe');
  execFileSync(process.env.ADB || 'adb', ['-s',serial,'shell'], { input: 'input text ' + value + '\n', stdio: ['pipe','ignore','ignore'] });
  await pause(300);
  if (/mInputShown=true/.test(adb('shell','dumpsys','input_method'))) adb('shell','input','keyevent','BACK');
}
async function fetchCode(previous) {
  for (let i=0; i<30; i++) {
    const { messages } = await (await fetch(mail + 'messages')).json();
    const item = messages.find(m => m.To.some(r => r.Address === email));
    if (item) {
      const data = await (await fetch(mail + 'message/' + item.ID)).json();
      const code = data.Text.match(/\b\d{8}\b/)[0];
      if (code !== previous) return code;
    }
    await pause(500);
  }
  throw Error('Mail fehlt');
}
async function confirmOnPC(first) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(endpoint);
    await page.getByRole('button',{name:'E-Mail bestätigen'}).click();
    await page.getByLabel('E-Mail-Adresse').fill(email);
    await pause(61000);
    await page.getByRole('button',{name:'Neuen Code anfordern'}).click();
    const replacement = await fetchCode(first);
    const submit = page.getByRole('button',{name:'E-Mail bestätigen'});
    await page.getByLabel('Bestätigungscode').fill(first);
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('ungültig');
    await page.getByLabel('Bestätigungscode').fill(replacement);
    await submit.click();
    await expect(page.getByRole('heading',{name:'Anmelden'})).toBeVisible();
  } finally { await browser.close(); }
}

// ADB reverse allein beendet keine bereits offenen Keep-Alive-Verbindungen.
const connections = new Set();
const proxy = createServer(client => {
  const upstream = connect(Number(bridge), '127.0.0.1');
  for (const socket of [client, upstream]) {
    connections.add(socket);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      connections.delete(socket);
      client.destroy();
      upstream.destroy();
    });
  }
  client.pipe(upstream).pipe(client);
});
if (cross) {
  assert.ok(adb('reverse','--list').includes('tcp:28080 tcp:' + bridge));
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  adb('reverse','tcp:28080','tcp:' + proxy.address().port);
}
try {
start();
await tap('Konto erstellen');
await fill('Anzeigename','Testperson');
await fill('E-Mail-Adresse',email);
await fill('Passwort',password);
await tap('☐ Ich stimme den Bedingungen zu.', 'CheckBox');
await tap('Konto erstellen');
await find('Bestätigungscode','EditText');
console.log('Android: Registrierung OK');
const code = await fetchCode();
await tap('Zur Anmeldung');
await fill('Passwort',password);
await tap('Anmelden');
await find('Anmeldung fehlgeschlagen');
console.log('Android: Anmeldung vor Aktivierung abgewiesen');
if (cross) await confirmOnPC(code);
else {
  start();
  await tap('E-Mail bestätigen');
  await fill('E-Mail-Adresse',email);
  await fill('Bestätigungscode',code);
  await tap('E-Mail bestätigen');
  await find('E-Mail bestätigt.');
}
console.log('Bestätigung OK');
await fill('Passwort',password);
await tap('Anmelden');
await find('Mein Konto');
start();
await find('Mein Konto');
console.log('Android: Anmeldung und Sitzungsprüfung nach Neustart OK');
if (cross) {
  proxy.close();
  for (const socket of connections) socket.destroy();
  adb('reverse','--remove','tcp:28080');
  try {
    await tap('Abmelden');
    await find('Abmeldung ausstehend');
    start();
    await find('Abmeldung ausstehend');
  } finally { adb('reverse','--no-rebind','tcp:28080','tcp:' + bridge); }
  await pause(12000);
} else await tap('Abmelden');
await find('Anmelden','Button');
start();
await find('Anmelden','Button');
console.log('Android: Abmeldung und Neustart OK');
} finally {
  if (cross) {
    if (proxy.listening) proxy.close();
    for (const socket of connections) socket.destroy();
    adb('reverse','tcp:28080','tcp:' + bridge);
  }
}
