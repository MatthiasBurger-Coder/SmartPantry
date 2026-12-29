import assert from 'node:assert/strict';
import {promisify} from 'node:util';
import {execFile,execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';

const app = process.env.SMARTPANTRY_ANDROID_PACKAGE ?? 'de.smartpantry.mobile';
assert.match(app, /^de\.smartpantry\.mobile(?:\.[a-z][a-z0-9]*)?$/);
const title = node => node['content-desc'] || node.text || '';
const bounds = node => node.bounds.match(/\d+/g).map(Number);
function visible(node) {
  const [x,y,right,bottom] = bounds(node);
  return right > x && bottom > y;
}

export function shoppingDevice(adb, serial, apiPort, webPort) {
  assert.match(serial,/^emulator-\d+$/);
  function run(...args) {
    try { return execFileSync(adb,['-s',serial,...args],{timeout:45000,stdio:['ignore','pipe','pipe']}); }
    catch { throw Error('ADB-Aufruf fehlgeschlagen auf ' + serial + ' (' + args[0] + ')'); }
  }
  function tree() {
    return parseTree(run('exec-out','uiautomator','dump','/dev/tty').toString());
  }
  function parseTree(raw) {
    return [...raw.matchAll(/<node\b([^>]*)>/g)].map(node =>
      Object.fromEntries([...node[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]))).filter(visible);
  }
  const size = run('shell','wm','size').toString().match(/(\d+)x(\d+)/g).at(-1).split('x').map(Number);
  function swipe(up) {
    const x = String(Math.round(size[0]/2));
    // Innerhalb der ScrollView beginnen, oberhalb der festen Aktion und der Navigation.
    const [top,bottom] = [.22,.64].map(n=>String(Math.floor(size[1]*n)));
    run('shell','input','swipe',x,up?bottom:top,x,up?top:bottom,'350');
  }
  async function find(name, predicate, scroll = true) {
    let previous = '', direction = true, ends = 0;
    for (let i=0;i<24;i++) {
      const dump=await promisify(execFile)(adb,['-s',serial,'exec-out','uiautomator','dump','/dev/tty'],{timeout:45000,windowsHide:true});
      const nodes=parseTree(dump.stdout), match=nodes.find(node=>predicate(node));
      if (match) return match;
      if (scroll) {
        const key = nodes.map(n=>n.bounds+title(n)).join('|');
        if (previous===key) { direction=!direction; ends++; }
        if (ends>2 && nodes.length) break;
        previous=key; swipe(direction);
      }
      await pause(250);
    }
    throw Error(serial + ' erwartet ' + name);
  }
  const matches = (n,text) => title(n) === text || title(n).startsWith(text+',');
  function touch(node) {
    const [x,y,right,bottom] = bounds(node);
    run('shell','input','tap',String(Math.round((x+right)/2)),String(Math.round((y+bottom)/2)));
  }
  async function press(text) {
    touch(await find(text,n=>{
      const [,top,,bottom]=bounds(n);
      return n.clickable==='true' && matches(n,text) && bottom-top>=24;
    }));
    await pause(300);
  }
  async function see(text,scroll=true) {
    await find(text,n=>title(n).includes(text),scroll);
  }
  async function fill(label,value,secret=false) {
    const input=n=>n.class==='android.widget.EditText' && n['content-desc']===label;
    touch(await find(label,input));
    await find(label,n=>input(n)&&n.focused==='true',false);
    run('shell','input','keycombination','113','29');
    run('shell','input','keyevent','67');
    run('shell','input','text',value.replaceAll(' ','%s'));
    await find(label,n=>input(n)&&(secret?n.text.length===value.length:n.text===value),false);
    run('shell','input','keyevent','4');
    await pause(350);
  }
  const start = () => run('shell','am','start','-W','-n',app+'/de.smartpantry.mobile.MainActivity');
  async function online() {
    run('reverse','tcp:48380','tcp:'+apiPort);
    run('reverse','tcp:48373','tcp:'+webPort);
    run('shell','cmd','connectivity','airplane-mode','disable');
  }
  return {
    press,see,fill,online,start,
    absent(text) { assert.ok(!tree().some(n=>title(n).includes(text)), serial+' zeigt einen entzogenen Wert'); },
    async login(email,password) {
      await online();
      start();
      await fill('E-Mail-Adresse',email);
      await fill('Passwort',password,true);
      await press('Anmelden');
    },
    async list() { await press('Einkaufsliste'); await press('Gemeinschaftsliste öffnen'); },
    offline() {
      run('shell','cmd','connectivity','airplane-mode','enable');
      run('reverse','--remove','tcp:48380');
      assert.equal(run('shell','cmd','connectivity','airplane-mode').toString().trim(),'enabled');
    },
    cold() { run('shell','am','force-stop',app); start(); },
    shot(file) { writeFileSync(file,run('exec-out','screencap','-p')); }
  };
}

// Beide Konten stehen nach dem gemeinsamen Einkaufsabschluss auf der Liste desselben Testhaushalts.
export async function checkShoppingRevocation(member,admin,evidence) {
  member.offline();
  await member.press('Marktoliven · 1 Glas in den Einkaufskorb legen');
  member.cold();
  await member.see('Offline · Letzte synchronisierte Liste',false);
  await member.see('Ausstehende Änderungen: 1');
  admin.cold(); await admin.press('Gemeinschaften');
  await admin.press('QA Lisa entfernen'); await admin.press('Bestätigen');
  await admin.see('Mitglieder (1)');
  await member.online();
  await member.see('Deine frühere Mitgliedschaft ist beendet',false);
  member.absent('QA Markt'); member.absent('Marktoliven'); member.absent('QA Alex');
  if (evidence) member.shot(evidence);
  member.offline(); member.cold();
  await member.see('Anmelden',false);
  member.absent('QA Markt'); member.absent('Marktoliven');
  await member.online();
  console.log('Geräteentzug: A startete mit ausstehendem Haken kalt. B entfernte A. A meldete den Entzug, entfernte die Daten und zeigte beim nächsten Offline-Kaltstart die Anmeldung.');
}
