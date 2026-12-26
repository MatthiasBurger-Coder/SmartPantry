import { spawn, execFileSync } from 'node:child_process';
import { connect as http2Connect, performServerHandshake } from 'node:http2';
import { connect, createServer } from 'node:net';
import { Duplex } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ports = { mobile: [14200, 4200], admin: [15173, 5173], backend: [18088, 8080] };
const host = '127.0.0.1';

function relay(left, right) {
  left.on('error', () => left.destroy());
  right.on('error', () => right.destroy());
  left.on('close', () => right.destroy());
  right.on('close', () => left.destroy());
  left.pipe(right).pipe(left);
}

// HTTP/2 transportiert unabhängige TCP-Verbindungen ueber die WSL-Standardstreams.
// Die eigentlichen HTTP- und WebSocket-Daten bleiben unverändert.
function listenOnWindows(windowsPort, linuxPort) {
  const pipe = Duplex.from({ readable: process.stdin, writable: process.stdout });
  const session = http2Connect('http://localhost', { createConnection: () => pipe });
  session.on('close', () => process.exit());
  session.on('error', error => { console.error(error.message); process.exit(1); });
  const listener = createServer(socket => {
    const stream = session.request({ ':method': 'CONNECT', ':authority': 'localhost' });
    relay(socket, stream);
  });
  listener.on('error', error => {
    console.error(`Windows-Port ${windowsPort}: ${error.message}`);
    process.exit(2);
  });
  listener.listen(windowsPort, host, () => console.error(`Chrome: http://${host}:${windowsPort} -> WSL :${linuxPort}`));
}

export function startBridge(service, retries = 2) {
  const [, linuxPort] = ports[service];
  const warn = message => console.error(`Windows-Brücke für ${service} inaktiv: ${message}`);
  let path;
  try {
    path = execFileSync('wslpath', ['-w', fileURLToPath(import.meta.url)], { encoding: 'utf8' }).trim();
  } catch (error) {
    warn(error.message);
    return;
  }
  const child = spawn('node.exe', [path, service], { stdio: ['pipe', 'pipe', 'inherit'] });
  child.on('error', error => warn(error.message));
  child.on('exit', code => {
    // WSL kann beim Start eines Windows-Prozesses vorübergehend ausfallen.
    if (code === 1 && retries > 0) {
      warn('Neuer Versuch in zwei Sekunden');
      setTimeout(() => startBridge(service, retries - 1), 2000);
    } else {
      warn(`Windows-Node beendet (Code ${code})`);
    }
  });
  child.once('spawn', () => {
    const pipe = Duplex.from({ readable: child.stdout, writable: child.stdin });
    const session = performServerHandshake(pipe);
    session.on('error', error => warn(error.message));
    session.on('stream', stream => {
      stream.respond({ ':status': 200 });
      relay(stream, connect(linuxPort, host));
    });
  });
}

if (process.platform === 'win32' && import.meta.main) {
  const service = process.argv[2];
  if (service === '--check') {
    for (const [name, [port]] of Object.entries(ports)) {
      const url = `http://${host}:${port}/api/health`;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok || (await response.json()).status !== 'UP') {
          throw new Error(`HTTP ${response.status}, Backend nicht bereit`);
        }
        console.log(`${name} ${url} OK`);
      } catch (error) {
        console.error(url, error.cause?.message || error.message);
        process.exitCode = 1;
      }
    }
  } else {
    if (!Object.hasOwn(ports, service)) throw new Error('Unbekannter Dienst');
    listenOnWindows(...ports[service]);
  }
}
