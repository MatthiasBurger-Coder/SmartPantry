import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { expect } from '@playwright/test';
import { startBridge } from '../scripts/windows-bridge.mjs';

const run = promisify(execFile);
const app = 'de.smartpantry.mobile';
const port = 'tcp:28080';

export async function adb(...args) {
  const serial = process.env.ANDROID_SERIAL;
  if (!/^emulator-\d+$/.test(serial ?? '')) throw Error('ANDROID_SERIAL für den Testemulator fehlt');
  const { stdout } = await run(process.env.ADB ?? 'adb', ['-s', serial, ...args],
    { timeout: 20000, encoding: 'utf8' });
  return stdout;
}

// Nur die erwarteten Felder unserer App auswerten. Keinen Geräteinhalt protokollieren.
async function view() {
  const xml = await adb('exec-out', 'uiautomator', 'dump', '/dev/tty');
  return (xml.match(/<node [^>]+>/g) ?? []).filter(node => node.includes(`package="${app}"`));
}

export function androidProbe() {
  const windows = process.platform === 'linux' && /\.exe$/i.test(process.env.ADB ?? '');
  let bridge;
  let forwarded = false;
  async function connect() {
    await adb('reverse', '--no-rebind', port, windows ? 'tcp:' + bridge.windowsPort : 'tcp:28081');
    forwarded = true;
  }
  async function disconnect() {
    if (!forwarded) return;
    await adb('reverse', '--remove', port);
    forwarded = false;
  }
  async function coldStart() {
    await adb('shell', 'am', 'start', '-S', '-n', app + '/.MainActivity');
  }
  return {
    connect, disconnect, coldStart,
    async start() {
      if (windows) {
        bridge = startBridge('android-test');
        await expect.poll(async () => {
          if (!bridge.connected) return '';
          try {
            const { stdout } = await run('node.exe', ['-e',
              `fetch('http://127.0.0.1:${bridge.windowsPort}/api/health').then(r=>r.json()).then(j=>console.log(j.status))`
            ], { timeout: 5000 });
            return bridge.connected ? stdout.trim() : '';
          } catch { return ''; }
        }, { message: 'Windows-Brücke zum isolierten Spring Boot', timeout: 15000 }).toBe('UP');
      }
      await connect();
      await coldStart();
    },
    async status(text) {
      await expect.poll(async () => {
        const nodes = await view();
        return nodes.some(n => n.includes(`text="${text}"`)) && !nodes.some(n => n.includes('Demo ·'));
      }, { timeout: 45000, message: 'Android erwartet ' + text }).toBe(true);
    },
    async retry() {
      const button = (await view()).find(n => n.includes('class="android.widget.Button"')
        && n.includes('content-desc="Erneut prüfen"') && n.includes('enabled="true"'));
      const bounds = button?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (!bounds) throw Error('Android – Wiederholung fehlt oder ist gesperrt');
      const [, left, top, right, bottom] = bounds.map(Number);
      await adb('shell', 'input', 'tap', String(Math.floor((left + right) / 2)), String(Math.floor((top + bottom) / 2)));
    },
    async stop() {
      try {
        await disconnect();
      } finally {
        bridge?.stop();
      }
    }
  };
}
