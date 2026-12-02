import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Detiene el entorno de desarrollo (Vite en 5173 y Nest en 3000).
// Uso: npm run stop            → cierra los procesos
//      npm run stop -- --dry-run → solo muestra qué cerraría

const PUERTOS = [3000, 5173];
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') + path.sep;
const SIMULAR = process.argv.includes('--dry-run');
// Procesos de desarrollo del proyecto: los vigilantes que relanzan el backend
// (nest --watch), Vite, concurrently y el backend compilado (dist/main).
const PATRON_DEV = /\b(nest start|vite|concurrently)\b|dist\/main/;
// Padres que los lanzan ("npm run dev", "npm exec concurrently", "npm run start:dev").
// Se cierran también: si quedan pausados no recogen a sus hijos y siguen en `jobs`.
const PATRON_PADRE = /^(npm|npx) (run|exec)\b/;
const ESPERA_MS = 1500;

console.log(`\n🧹 Limpiando procesos de Frontend (5173) y Backend (3000)...${SIMULAR ? ' [simulación]' : ''}`);

if (process.platform === 'win32') {
  detenerEnWindows();
} else {
  await detenerEnUnix();
}

function detenerEnWindows() {
  // 1. Matar procesos escuchando en 3000 y 5173
  try {
    const psCmd = `powershell -NoProfile -Command "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in ${PUERTOS.join(', ')} } | Select-Object -ExpandProperty OwningProcess -Unique"`;
    const output = execSync(psCmd, { encoding: 'utf8' }).trim();
    if (output) {
      const pids = output.split(/\r?\n/).map(p => p.trim()).filter(Boolean);
      for (const pid of pids) {
        if (SIMULAR) {
          console.log(`• Se detendría el proceso en puerto (PID ${pid}).`);
          continue;
        }
        try {
          execSync(`taskkill /pid ${pid} /T /F`);
          console.log(`✅ Proceso en puerto (PID ${pid}) detenido.`);
        } catch {
          // Ignorar si ya se cerró
        }
      }
    } else {
      console.log('ℹ️ No hay procesos ocupando los puertos 3000 ni 5173.');
    }
  } catch {
    console.log('ℹ️ Verificación de puertos completada.');
  }

  // 2. Cerrar instancias de nest.exe si quedaron activas
  if (!SIMULAR) {
    try {
      execSync(`powershell -NoProfile -Command "Stop-Process -Name nest -Force -ErrorAction SilentlyContinue"`);
    } catch {}
  }
  console.log('✨ Puertos y procesos completamente liberados.\n');
}

async function detenerEnUnix() {
  const procesos = listarProcesos();
  const objetivos = new Map();

  for (const pid of pidsEscuchandoEnPuertos()) {
    objetivos.set(pid, procesos.get(pid) ?? { stat: '', cmd: '(desconocido)' });
  }
  for (const [pid, info] of procesos) {
    if (info.cmd.includes(RAIZ) && PATRON_DEV.test(info.cmd)) objetivos.set(pid, info);
  }
  agregarPadresNpm(objetivos, procesos);
  objetivos.delete(process.pid);
  objetivos.delete(process.ppid);

  if (objetivos.size === 0) {
    console.log('ℹ️ No hay procesos de desarrollo activos ni puertos ocupados.\n');
    return;
  }

  for (const [pid, info] of objetivos) {
    const pausado = info.stat.startsWith('T') ? ' (pausado con Ctrl+Z)' : '';
    console.log(`${SIMULAR ? '•' : '⏹ '} PID ${pid}${pausado}: ${resumir(info.cmd)}`);
  }
  if (SIMULAR) {
    console.log(`\nSe detendrían ${objetivos.size} procesos. Ejecuta "npm run stop" para cerrarlos.\n`);
    return;
  }

  const pids = [...objetivos.keys()];
  // Un proceso pausado no atiende SIGTERM hasta que se reanuda: por eso SIGCONT.
  pids.forEach(pid => enviar(pid, 'SIGTERM'));
  pids.forEach(pid => enviar(pid, 'SIGCONT'));
  await new Promise(resolve => setTimeout(resolve, ESPERA_MS));

  vivos(pids).forEach(pid => enviar(pid, 'SIGKILL'));
  await new Promise(resolve => setTimeout(resolve, 300));

  const sinPermiso = vivos(pids);
  if (sinPermiso.length) {
    console.log(`⚠️ No se pudieron cerrar: ${sinPermiso.join(', ')}. Prueba con: kill -9 ${sinPermiso.join(' ')}\n`);
    process.exitCode = 1;
    return;
  }
  console.log(`✨ ${pids.length} procesos detenidos. Puertos 3000 y 5173 liberados.\n`);
}

function ejecutar(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    // lsof termina con código 1 cuando no encuentra nada.
    return error.stdout ?? '';
  }
}

function pidsEscuchandoEnPuertos() {
  const filtros = PUERTOS.map(p => `-iTCP:${p}`).join(' ');
  return ejecutar(`lsof -nP -t ${filtros} -sTCP:LISTEN`)
    .split('\n')
    .map(Number)
    .filter(Boolean);
}

function listarProcesos() {
  const procesos = new Map();
  for (const linea of ejecutar('ps -ax -o pid=,ppid=,stat=,command=').split('\n')) {
    const partes = linea.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/);
    if (partes) {
      procesos.set(Number(partes[1]), { ppid: Number(partes[2]), stat: partes[3], cmd: partes[4] });
    }
  }
  return procesos;
}

function agregarPadresNpm(objetivos, procesos) {
  for (const pid of [...objetivos.keys()]) {
    let padre = procesos.get(pid)?.ppid;
    while (padre > 1 && !objetivos.has(padre)) {
      const info = procesos.get(padre);
      if (!info || !PATRON_PADRE.test(info.cmd)) break;
      objetivos.set(padre, info);
      padre = info.ppid;
    }
  }
}

// Vivos = siguen en la tabla de procesos y no son zombis (estado Z).
function vivos(pids) {
  const procesos = listarProcesos();
  return pids.filter(pid => procesos.has(pid) && !procesos.get(pid).stat.startsWith('Z'));
}

function enviar(pid, senal) {
  try {
    process.kill(pid, senal);
  } catch {
    // Ya terminó o no tenemos permiso; se comprueba después.
  }
}

function resumir(cmd) {
  const corto = cmd.replaceAll(RAIZ, '');
  return corto.length > 90 ? `${corto.slice(0, 87)}...` : corto;
}
