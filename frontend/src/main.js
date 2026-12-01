/** OrbitWatch UI: local SGP4 animation; remote API used for elements and pass windows. */
import './style.css';
import { Globe } from './globe.js';
import { meanPeriod, observerAngles, sample } from './propagation.js';

const $ = id => document.getElementById(id);
const state = {
  records: [], groups: [], chosen: null, observer: null, offsetHours: 0,
  listed: [], dark: localStorage.getItem('orbitwatch-theme') !== 'light',
};
let lastRefresh = 0;
let lastDetailRequest = 0;
let lastTimeKey = '';
let passSerial = 0;

if (!state.dark) document.documentElement.classList.add('light');

async function api(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (opts.body) headers['Content-Type'] = 'application/json';
  if (opts.method && opts.method !== 'GET') {
    const key = $('admin-token').value.trim();
    if (key) headers.Authorization = `Bearer ${key}`;
  }
  const response = await fetch(path, { ...opts, headers });
  let value = null;
  try { value = await response.json(); } catch { /* e.g. upstream connection failed */ }
  if (!response.ok) {
    throw new Error(typeof value?.detail === 'string' ? value.detail : `HTTP ${response.status}`);
  }
  return value;
}

function toast(message, duration = 4500) {
  const box = $('toast');
  box.textContent = message;
  box.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => box.classList.remove('show'), duration);
}

function time() { return new Date(Date.now() + state.offsetHours * 3600000); }
function fmt(value, digits = 2) { return Number.isFinite(value) ? value.toFixed(digits) : '—'; }
function clock(date) { return date.toISOString().slice(0, 19).replace('T', ' ') + ' UTC'; }
function labelDate(date) { return new Date(date).toLocaleString(undefined, {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}) + ' UTC'; }
function shortName(s, max = 43) { return s.length > max ? `${s.slice(0, max)}…` : s; }

let globe;
try {
  globe = new Globe($('globe-view'), selectSatellite);
} catch (error) {
  toast(`Não foi possível iniciar WebGL: ${error.message}`, 15000);
  $('globe-view').insertAdjacentText('afterbegin', 'WebGL indisponível no navegador. Use Chrome, Firefox ou Edge com aceleração 3D.');
}

async function loadGroups() {
  try {
    state.groups = await api('/api/groups');
    const loaded = state.groups.filter(g => g.loaded && g.slug !== 'manual');
    $('cache-status').textContent = `${loaded.length} grupos carregados`;
    const retain = $('group-filter').value;
    const options = state.groups.map(g => {
      const opt = document.createElement('option');
      opt.value = g.slug;
      opt.textContent = `${g.label}${g.loaded ? '' : ' (não carregado)'}`;
      return opt;
    });
    $('group-filter').replaceChildren(new Option('Todos os grupos', ''), ...options);
    $('group-filter').value = retain;
    $('group-load').replaceChildren(...state.groups.filter(g => g.slug !== 'manual').map(g => new Option(g.label, g.slug)));
    $('group-load').value = 'starlink';
    $('stream-status').textContent = loaded.length ? 'DADOS ATUALIZÁVEIS' : 'AGUARDANDO CELESTRAK';
  } catch (error) {
    $('stream-status').textContent = 'API OFFLINE';
    toast(`Não foi possível obter grupos: ${error.message}`);
  }
}

async function loadCatalog() {
  try {
    const response = await api('/api/satellites?limit=20000');
    state.records = response.items;
    $('catalog-count').textContent = response.total.toLocaleString();
    const retain = $('operator-filter').value;
    const operators = [...new Set(state.records.map(s => s.operator).filter(Boolean))].sort();
    $('operator-filter').replaceChildren(new Option('Todos', ''), ...operators.map(s => new Option(s, s)));
    $('operator-filter').value = retain;
    if (state.chosen) state.chosen = state.records.find(s => s.id === state.chosen.id) || null;
    updateList();
    lastRefresh = 0;
  } catch (error) { toast(`Falha ao carregar catálogo: ${error.message}`); }
}

function filteredRecords() {
  const q = $('search').value.toLowerCase().trim();
  const group = $('group-filter').value;
  const operator = $('operator-filter').value;
  return state.records.filter(s =>
    (!q || s.name.toLowerCase().includes(q) || String(s.id).includes(q)) &&
    (!group || s.groups.includes(group)) && (!operator || s.operator === operator));
}

function updateList() {
  state.listed = filteredRecords();
  $('list-count').textContent = `${state.listed.length.toLocaleString()} objetos`;
  const container = $('sat-list');
  container.replaceChildren();
  if (!state.listed.length) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = state.records.length
      ? 'Nenhum satélite corresponde aos filtros. Experimente outro grupo.'
      : 'Nenhum conjunto orbital no cache. O servidor buscará as fontes configuradas; verifique o acesso à internet.';
    container.appendChild(p);
    return;
  }
  for (const item of state.listed.slice(0, 130)) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'sat-entry';
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', state.chosen?.id === item.id ? 'true' : 'false');
    if (state.chosen?.id === item.id) button.classList.add('selected');
    const left = document.createElement('span');
    const name = document.createElement('span'); name.className = 'sat-name'; name.textContent = shortName(item.name, 34);
    const sub = document.createElement('span'); sub.className = 'sat-sub'; sub.textContent = `NORAD ${item.id} · ${item.groups[0]}`;
    const tag = document.createElement('span'); tag.className = 'sat-indicator'; tag.textContent = 'SGP4';
    left.append(name, sub); button.append(left, tag);
    button.onclick = () => selectSatellite(item.id);
    container.appendChild(button);
  }
  if (state.listed.length > 130) {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = 'Exibindo os primeiros 130 resultados na lista. Filtre por nome/NORAD para localizar outros objetos; o globo exibe até 1.200.';
    container.append(p);
  }
}

function selectSatellite(id) {
  const entry = state.records.find(s => s.id === id);
  if (!entry) return;
  state.chosen = entry;
  $('object-placeholder').hidden = true;
  $('object-detail').hidden = false;
  $('selected-name').textContent = entry.name;
  $('selected-id').textContent = `NORAD ID · ${entry.id} · ${entry.groups.join(', ')}`;
  $('metric-operator').textContent = entry.operator || 'Desconhecido';
  updateList();
  lastRefresh = 0;
  renderScene();
  getDetailedPosition();
  if (state.observer) loadPasses();
}

function applyTelemetry(p, elementEpoch = null) {
  if (!p || !state.chosen) return;
  $('metric-alt').textContent = fmt(p.altitude_km ?? p.altitude, 1);
  $('metric-speed').textContent = fmt(p.velocity_km_s ?? p.velocity, 2);
  $('metric-lat').textContent = `${fmt(p.latitude_deg ?? p.latitude, 4)}°`;
  $('metric-lon').textContent = `${fmt(p.longitude_deg ?? p.longitude, 4)}°`;
  let inclination;
  if (state.chosen.format === 'omm') inclination = Number(state.chosen.elements.INCLINATION);
  else inclination = Number(state.chosen.line2.slice(8, 16));
  $('metric-inc').textContent = fmt(p.inclination_deg ?? inclination, 1) + '°';
  $('metric-period').textContent = fmt(p.period_minutes ?? meanPeriod(state.chosen), 1);
  const epoch = elementEpoch || p.element_epoch || state.chosen.epoch;
  if (epoch) {
    $('metric-epoch').textContent = labelDate(epoch + (epoch.endsWith('Z') || epoch.includes('+') ? '' : 'Z'));
    const ageDays = Math.abs((time().getTime() - new Date(epoch + (epoch.endsWith('Z') || epoch.includes('+') ? '' : 'Z')).getTime()) / 86400000);
    $('element-warning').textContent = ageDays > 14 ? `⚠ TLE/OMM antigo (${Math.round(ageDays)}d)` : '';
  } else $('metric-epoch').textContent = '—';
  if (state.observer) {
    const {lat, lon} = state.observer;
    const data = observerAngles(state.chosen, time(), lat, lon);
    $('observer-live').textContent = data
      ? `Azimute ${fmt(data.azimuth, 1)}° · elevação ${fmt(data.elevation, 1)}° · distância ${fmt(data.range, 0)} km`
      : 'Não foi possível calcular elevação.';
  }
}

async function getDetailedPosition() {
  if (!state.chosen) return;
  const id = state.chosen.id;
  const query = new URLSearchParams({at: time().toISOString()});
  if (state.observer) { query.set('lat', state.observer.lat); query.set('lon', state.observer.lon); }
  try {
    const data = await api(`/api/position/${id}?${query}`);
    if (state.chosen?.id === id) applyTelemetry(data, data.element_epoch);
  } catch (error) { toast(`Erro de posição: ${error.message}`); }
}

function renderScene() {
  if (!globe) return;
  const list = filteredRecords().slice(0, 1200);
  if (state.chosen && !list.some(s => s.id === state.chosen.id)) list.push(state.chosen);
  const current = time();
  const rendered = globe.update(list, current, state.chosen?.id);
  $('render-count').textContent = rendered.toLocaleString();
  if (state.chosen) {
    const p = sample(state.chosen, current);
    if (p) applyTelemetry(p);
  }
}

async function loadPasses() {
  if (!state.chosen || !state.observer) return;
  const serial = ++passSerial;
  $('pass-section').hidden = false;
  $('passes').textContent = 'Calculando passagens…';
  const {lat, lon} = state.observer;
  const {id} = state.chosen;
  const params = new URLSearchParams({lat,lon,at:time().toISOString(),hours:'48',min_elevation:'10'});
  try {
    const data = await api(`/api/passes/${id}?${params}`);
    if (passSerial !== serial) return;
    $('passes').replaceChildren();
    if (!data.passes.length) {
      const p = document.createElement('p'); p.className='tiny-note';
      p.textContent = 'Nenhuma passagem completa acima de 10° no período selecionado.';
      $('passes').append(p);
    }
    for (const pass of data.passes.slice(0, 6)) {
      const item = document.createElement('div'); item.className='pass-item';
      const start = document.createElement('span'); start.textContent=`Início: ${labelDate(pass.rise)}`;
      const peak = document.createElement('b'); peak.textContent=`Máx. ${fmt(pass.max_elevation_deg,1)}°`;
      const end = document.createElement('span'); end.textContent=`Fim: ${labelDate(pass.set)}`;
      item.append(start, peak, end); $('passes').append(item);
    }
  } catch (error) {
    if (serial === passSerial) $('passes').textContent = `Falha: ${error.message}`;
  }
}

function applyObserver(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) {
    toast('Informe latitude entre −90/90 e longitude entre −180/180.'); return;
  }
  state.observer = { lat, lon };
  $('observer-lat').value = lat;
  $('observer-lon').value = lon;
  $('observer-status').textContent = `Estação: ${fmt(lat, 4)}°, ${fmt(lon, 4)}°`;
  globe?.setObserver(lat, lon);
  if (state.chosen) { getDetailedPosition(); loadPasses(); }
  // No precise location is sent to CelesTrak; pass calculation runs on your backend.
  localStorage.setItem('orbitwatch-observer', JSON.stringify(state.observer));
}

function updateClock() {
  const d = time();
  $('utc-clock').textContent = d.toISOString().slice(11, 19) + ' UTC';
  $('sim-time').textContent = clock(d);
  $('time-mode-label').textContent = state.offsetHours === 0 ? 'Modo tempo real' : 'Simulação temporal · SGP4';
  $('time-offset').textContent = state.offsetHours === 0 ? 'AGORA' : `T${state.offsetHours > 0 ? '+' : ''}${state.offsetHours}h`;
}

function setOffset(hours) {
  state.offsetHours = Math.min(24, Math.max(-24, hours));
  $('time-range').value = state.offsetHours;
  updateClock(); renderScene();
  if (state.chosen) { getDetailedPosition(); if(state.observer) loadPasses(); }
}

$('demo-target').addEventListener('change', e => {
  const id = Number(e.target.value);
  if (!id) return;
  if (state.records.some(x => x.id === id)) selectSatellite(id);
  else toast('Objeto não encontrado no cache atual. Carregue um grupo que contenha este satélite.');
});
$('search').addEventListener('input', () => {updateList();renderScene();});
$('group-filter').addEventListener('change', () => {updateList();renderScene();});
$('operator-filter').addEventListener('change', () => {updateList();renderScene();});
$('time-range').addEventListener('input', e => { state.offsetHours=Number(e.target.value); updateClock(); renderScene(); });
$('time-range').addEventListener('change', () => { getDetailedPosition(); if (state.observer) loadPasses(); });
$('realtime').onclick = () => setOffset(0);
$('plus-hour').onclick = () => setOffset(state.offsetHours+1);
$('minus-hour').onclick = () => setOffset(state.offsetHours-1);
$('theme-toggle').onclick = () => {
  state.dark = !state.dark;
  document.documentElement.classList.toggle('light', !state.dark);
  localStorage.setItem('orbitwatch-theme', state.dark ? 'dark' : 'light');
};
$('apply-location').onclick = () => {
  if (!$('observer-lat').value.trim() || !$('observer-lon').value.trim()) { toast('Informe ambas as coordenadas.'); return; }
  applyObserver(Number($('observer-lat').value), Number($('observer-lon').value));
};
$('locate').onclick = () => {
  if (!navigator.geolocation) { toast('Geolocalização indisponível.'); return; }
  navigator.geolocation.getCurrentPosition(
    pos => applyObserver(pos.coords.latitude, pos.coords.longitude),
    err => toast(`Geolocalização não autorizada ou indisponível (${err.message}).`),
    { enableHighAccuracy: false, timeout: 10000 },
  );
};
$('open-import').onclick = () => $('import-dialog').showModal();
$('close-import').onclick = () => $('import-dialog').close();
$('tle-file').onchange = async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (file.size > 1_000_000) { toast('Limite de arquivo: 1 MB');return; }
  $('tle-input').value = await file.text();
};
$('import-submit').onclick = async () => {
  const button = $('import-submit'); button.disabled=true;
  try {
    const result = await api('/api/import/tle', {method:'POST', body:JSON.stringify({text:$('tle-input').value})});
    toast(`${result.imported} conjunto(s) TLE importado(s) com sucesso.`);
    $('import-dialog').close(); await loadGroups(); await loadCatalog();
  } catch (error) { toast(`Erro ao importar: ${error.message}`); }
  finally {button.disabled=false;}
};
$('load-group').onclick = async () => {
  const group=$('group-load').value;
  if (!group) return;
  const button=$('load-group');button.disabled=true;
  try {
    const result=await api(`/api/groups/${encodeURIComponent(group)}/refresh`, {method:'POST'});
    if (result.status==='error') throw new Error(result.error);
    await loadGroups(); await loadCatalog();
    $('group-filter').value=group; updateList(); renderScene();
    toast(`Grupo ${group}: ${result.count} elementos (${result.status}).`);
  } catch (error) { toast(`Falha ao importar grupo: ${error.message}`); }
  finally {button.disabled=false;}
};
$('refresh-data').onclick = async () => {
  const button=$('refresh-data');button.disabled=true;
  try {
    const groups=state.groups.filter(g=>g.loaded && g.slug!=='manual');
    for (const group of groups) await api(`/api/groups/${group.slug}/refresh`,{method:'POST'});
    await loadGroups();await loadCatalog(); toast('Cache verificado. A fonte respeita o intervalo mínimo configurado.');
  } catch (error) { toast(`Atualização falhou: ${error.message}`); }
  finally {button.disabled=false;}
};

// Optional observer location is held in this browser only; nothing is uploaded to CelesTrak.
try {
  const last = JSON.parse(localStorage.getItem('orbitwatch-observer') || 'null');
  if (last && Number.isFinite(last.lat) && Number.isFinite(last.lon)) applyObserver(last.lat, last.lon);
} catch { /* ignore corrupt preferences */ }

updateClock();
setInterval(() => {
  updateClock();
  if (Date.now() - lastRefresh > 1800) { renderScene(); lastRefresh=Date.now(); }
  if (state.chosen && Date.now()-lastDetailRequest > 30000) {
    getDetailedPosition(); lastDetailRequest=Date.now();
  }
}, 1000);
(async () => {
  await loadGroups();await loadCatalog();renderScene();
  // Server refresh runs independently; UI polls with a conservative interval.
  setInterval(async () => {await loadGroups();await loadCatalog();}, 60000);
})();
