import { spawn } from 'node:child_process';
import { release } from 'node:os';
import { startBridge } from './windows-bridge.mjs';

const service = process.argv[2];
const commands = {
  backend: ['docker', 'compose', 'up', 'backend'],
  admin: [process.execPath, process.env.npm_execpath, 'start', '-w', '@smartpantry/admin'],
  metro: [process.execPath, process.env.npm_execpath, 'start', '-w', '@smartpantry/mobile', '--', '--port', '28082']
};
if (!Object.hasOwn(commands, service)) throw new Error('Unbekannter Dienst');

const [command, ...args] = commands[service];
const app = spawn(command, [...args, ...process.argv.slice(3)], { stdio: 'inherit' });
app.on('error', error => { console.error(error.message); process.exit(1); });
app.on('exit', code => process.exit(code ?? 1));

// Die Standardports bleiben auch ohne Windows-Node oder bei Portkonflikten nutzbar.
if (process.platform === 'linux' && /microsoft/i.test(release()) && process.env.SMARTPANTRY_BRIDGE !== '0') {
  const bridge = startBridge(service);
  process.once('exit', bridge.stop);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      bridge.stop();
      app.kill(signal);
    });
  }
}
