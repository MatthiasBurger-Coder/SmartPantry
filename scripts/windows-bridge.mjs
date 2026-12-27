import { spawn, execFileSync } from 'node:child_process';
import { Console } from 'node:console';
import { connect as http2Connect, performServerHandshake } from 'node:http2';
import { connect, createServer } from 'node:net';
import { resolve } from 'node:path';
import { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ports = { admin: [35173, 25173], backend: [38080, 28080] };
const host = '127.0.0.1';
const script = fileURLToPath(import.meta.url);
const listenerError = 2;

function servicePorts(service, testPort = '38081') {
  if (service === 'metro') return [38082, 28082];
  if (service === 'android-test') {
    if (!/^\d{4,5}$/.test(testPort) || Number(testPort) < 1024 || Number(testPort) > 65535)
      throw new Error('Ungültiger Windows-Testport');
    return [Number(testPort), 28081];
  }
  if (!Object.hasOwn(ports, service)) throw new Error(`Unbekannter Dienst: ${service}`);
  return ports[service];
}

function relay(left, right) {
  left.on('error', () => left.destroy());
  right.on('error', () => right.destroy());
  left.on('close', () => right.destroy());
  right.on('close', () => left.destroy());
  left.pipe(right).pipe(left);
}

export function openTunnel(session, socket) {
  if (session.closed || session.destroyed) {
    socket.destroy();
    return;
  }
  try {
    const stream = session.request({ ':method': 'CONNECT', ':authority': 'localhost' });
    relay(socket, stream);
  } catch (error) {
    socket.destroy();
    console.error('CONNECT fehlgeschlagen:', error.message);
  }
}

// HTTP/2 transportiert unabhängige TCP-Verbindungen über die WSL-Standardstreams.
function listenOnWindows(windowsPort, linuxPort) {
  // stdout gehört ausschließlich dem Protokoll, auch console.log muss nach stderr.
  globalThis.console = new Console(process.stderr, process.stderr);
  const listener = createServer();
  listener.on('error', error => {
    console.error(`Windows-Port ${windowsPort}: ${error.message}`);
    process.exit(listenerError);
  });
  listener.listen(windowsPort, host, () => {
    const pipe = Duplex.from({ readable: process.stdin, writable: process.stdout });
    const session = http2Connect('http://localhost', { createConnection: () => pipe });
    session.on('close', () => process.exit());
    session.on('error', error => { console.error(error.message); process.exit(1); });
    listener.on('connection', socket => openTunnel(session, socket));
    console.error(`Chrome: http://${host}:${windowsPort} -> WSL :${linuxPort}`);
  });
}

export function startBridge(service, retries = 2) {
  const [windowsPort, linuxPort] = servicePorts(service, process.env.SMARTPANTRY_ANDROID_TEST_PORT);
  const warn = message => console.error(`Windows-Brücke für ${service} inaktiv: ${message}`);
  let child, session, timer;
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    session?.destroy();
    child?.kill();
  }

  function launch(path) {
    const current = spawn('node.exe', [path, service, String(windowsPort)], { stdio: ['pipe', 'pipe', 'inherit'] });
    child = current;
    current.once('error', error => { if (!stopped) warn(error.message); });
    current.once('close', (code, signal) => {
      session?.destroy();
      session = undefined;
      child = undefined;
      if (stopped || code < 0) return;
      if (code === null) {
        warn(`Windows-Node durch Signal ${signal} beendet`);
      } else if (code === listenerError) {
        warn(`Windows-Port ${windowsPort} nicht verfügbar, kein erneuter Start`);
      } else if (code === 1 && retries > 0) {
        retries--;
        warn('Neuer Versuch in zwei Sekunden');
        timer = setTimeout(launch, 2000, path);
      } else {
        warn(`Windows-Node beendet (Code ${code})`);
      }
    });
    // Erst nach dem HTTP/2-Verbindungsaufbau der Gegenseite schreiben.
    // Bei Startfehlern kann stdin bereits beim spawn-Ereignis geschlossen sein.
    current.stdout.once('readable', () => {
      if (stopped || current !== child || !current.stdout.readableLength || !current.stdin.writable) return;
      const pipe = Duplex.from({ readable: current.stdout, writable: current.stdin });
      session = performServerHandshake(pipe);
      session.on('error', error => { if (!stopped) warn(error.message); });
      session.on('stream', stream => {
        stream.respond({ ':status': 200 });
        relay(stream, connect(linuxPort, host));
      });
    });
  }

  try {
    launch(execFileSync('wslpath', ['-w', script], { encoding: 'utf8' }).trim());
  } catch (error) {
    warn(error.message);
  }
  // Ein fremder Dienst kann auf dem belegten Port ebenfalls UP melden.
  return { stop, windowsPort, get connected() { return !!session && !session.closed && !session.destroyed; } };
}

export async function checkHealth(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}, Backend und /api-Proxy prüfen`);
  let health;
  try {
    health = await response.json();
  } catch {
    throw new Error('Ungültiges JSON von /api/health. Zielport und /api-Proxy prüfen.');
  }
  if (health?.status !== 'UP') throw new Error('Backend nicht bereit');
}

const isMain = import.meta.main ?? (process.argv[1] && script === resolve(process.argv[1]));
if (process.platform === 'win32' && isMain) {
  const service = process.argv[2];
  if (service === '--check') {
    for (const [name, [port]] of Object.entries(ports)) {
      const url = `http://${host}:${port}/api/health`;
      try {
        await checkHealth(await fetch(url, { signal: AbortSignal.timeout(8000) }));
        console.log(`${name} ${url} OK`);
      } catch (error) {
        console.error(url, error.cause?.message || error.message);
        process.exitCode = 1;
      }
    }
  } else {
    listenOnWindows(...servicePorts(service, process.argv[3]));
  }
}
