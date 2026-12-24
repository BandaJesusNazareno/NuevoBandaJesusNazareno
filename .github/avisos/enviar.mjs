// Envía los avisos de la agenda a los móviles que han pulsado la campana.
// Lo ejecuta GitHub cada pocos minutos (ver .github/workflows/avisos.yml).
// La clave de Firebase NO está aquí: se guarda en GitHub como secreto FIREBASE_CUENTA.
import { createSign } from 'node:crypto';

const ZONA = 'Europe/Madrid';
const MIN = 60_000;
const ANTELACION = 120 * MIN;       // recordatorio: 2 horas antes
const ESPERA_MAXIMA = 50 * MIN;     // si falta poco para un recordatorio, espera para enviarlo a su hora
const APP = 'https://bandajesusnazareno.github.io/NuevoBandaJesusNazareno/';
const CAMPOS = ['titulo', 'tipo', 'fecha', 'hora', 'lugar', 'detalles'];

if (!process.env.FIREBASE_CUENTA) {
    console.log('Falta el secreto FIREBASE_CUENTA. Todavía no se envía ningún aviso.');
    process.exit(0);
}
let cuenta;
try {
    cuenta = JSON.parse(process.env.FIREBASE_CUENTA);
} catch {
    console.error('El secreto FIREBASE_CUENTA no es válido: hay que pegar el archivo entero, desde { hasta }.');
    process.exit(1);
}
const BASE = `https://firestore.googleapis.com/v1/projects/${cuenta.project_id}/databases/(default)/documents`;

// ---------- Acceso a Google ----------
let acceso = { token: '', caduca: 0 };
async function tokenAcceso() {
    if (Date.now() < acceso.caduca) return acceso.token;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const ahora = Math.floor(Date.now() / 1000);
    const cuerpo = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
        iss: cuenta.client_email,
        aud: 'https://oauth2.googleapis.com/token',
        scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
        iat: ahora,
        exp: ahora + 3600
    });
    const firma = createSign('RSA-SHA256').update(cuerpo).sign(cuenta.private_key, 'base64url');
    const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: cuerpo + '.' + firma })
    });
    if (!r.ok) throw new Error('Google no acepta la clave (' + r.status + ')');
    acceso = { token: (await r.json()).access_token, caduca: Date.now() + 50 * MIN };
    return acceso.token;
}
async function api(url, method = 'GET', body) {
    return fetch(url, {
        method,
        headers: { authorization: 'Bearer ' + await tokenAcceso(), 'content-type': 'application/json' },
        body: body && JSON.stringify(body)
    });
}
async function apiOk(...args) {
    const r = await api(...args);
    if (!r.ok) throw new Error('Firebase respondió ' + r.status);
    return r.json();
}

// ---------- Datos ----------
const texto = (campo) => campo?.stringValue ?? '';
async function leerAgenda(hoy) {
    const filas = await apiOk(BASE + ':runQuery', 'POST', {
        structuredQuery: {
            from: [{ collectionId: 'eventos' }],
            where: { fieldFilter: { field: { fieldPath: 'fecha' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: hoy } } }
        }
    });
    const agenda = {};
    for (const { document: d } of filas) {
        if (d) agenda[d.name.split('/').pop()] = Object.fromEntries(CAMPOS.map((c) => [c, texto(d.fields?.[c])]));
    }
    return agenda;
}
async function leerEstado() {
    const r = await api(BASE + '/avisos_estado/agenda');
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Firebase respondió ' + r.status);
    return JSON.parse(texto((await r.json()).fields?.json));
}
const guardarEstado = (e) => apiOk(BASE + '/avisos_estado/agenda', 'PATCH', { fields: { json: { stringValue: JSON.stringify(e) } } });
async function leerMoviles() {
    const moviles = new Map();
    let pagina = '';
    do {
        const r = await apiOk(`${BASE}/tokens?pageSize=300${pagina && '&pageToken=' + encodeURIComponent(pagina)}`);
        for (const d of r.documents ?? []) {
            const t = texto(d.fields?.token);
            if (t) moviles.set(t, [...(moviles.get(t) ?? []), d.name]);
        }
        pagina = r.nextPageToken ?? '';
    } while (pagina);
    return moviles;
}

// ---------- Fechas (siempre en hora de España) ----------
function partesMadrid(ms) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone: ZONA, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(ms).map((x) => [x.type, x.value]));
    return { fecha: `${p.year}-${p.month}-${p.day}`, hora: +p.hour, comoUTC: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) };
}
function inicio(ev) {
    const f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev.fecha);
    const h = /(\d{1,2})(?:\s*[:.]\s*(\d{2}))?/.exec(ev.hora);
    if (!f || !h || +h[1] > 23) return null;
    const utc = Date.UTC(+f[1], +f[2] - 1, +f[3], +h[1], +(h[2] ?? 0));
    let ms = utc;
    for (let i = 0; i < 2; i++) ms = utc - (partesMadrid(ms).comoUTC - ms);
    return ms;
}
const pendiente = (ev, ahora) => {
    const t = inicio(ev);
    return t === null ? ev.fecha >= partesMadrid(ahora).fecha : t > ahora;
};

// ---------- Textos ----------
const nombre = (ev) => ev.titulo || ev.tipo || 'Acto';
function cuando(ev) {
    const f = new Date(ev.fecha + 'T12:00:00Z');
    const dia = isNaN(f) ? ev.fecha : new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(f);
    return dia.charAt(0).toUpperCase() + dia.slice(1) + (ev.hora ? ', ' + ev.hora : '');
}
const resumen = (ev) => cuando(ev) + (ev.lugar ? ' · ' + ev.lugar : '');

// ---------- Envío ----------
async function enviar(aviso) {
    const moviles = await leerMoviles();
    let bien = 0, bajas = 0, fallos = 0;
    for (const [token, documentos] of moviles) {
        const r = await api(`https://fcm.googleapis.com/v1/projects/${cuenta.project_id}/messages:send`, 'POST', {
            message: {
                token,
                data: { title: aviso.titulo, body: aviso.cuerpo, tag: aviso.etiqueta, url: APP },
                webpush: { headers: { TTL: '7200', Urgency: 'high' } }
            }
        });
        if (r.ok) { bien++; continue; }
        const error = await r.text();
        if (r.status === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(error)) {
            bajas++; // Ese móvil ya no recibe avisos: se quita de la lista
            for (const d of documentos) await api('https://firestore.googleapis.com/v1/' + d, 'DELETE');
        } else {
            fallos++;
            console.log('Fallo al enviar:', r.status);
        }
    }
    console.log(`Aviso «${aviso.tipo}»: ${bien} enviados, ${bajas} móviles dados de baja, ${fallos} fallos`);
    if (fallos && !bien) throw new Error('No se ha podido enviar a ningún móvil');
}

function novedades(antes, agenda, ahora) {
    const lista = [];
    for (const [id, ev] of Object.entries(agenda)) {
        if (!pendiente(ev, ahora)) continue;
        const previo = antes[id];
        if (!previo) {
            lista.push({ id, tipo: 'nuevo', titulo: '📅 Nuevo: ' + nombre(ev), cuerpo: resumen(ev) });
        } else if (CAMPOS.some((c) => (previo[c] ?? '') !== ev[c])) {
            lista.push({ id, tipo: 'cambio', titulo: '✏️ Cambio: ' + nombre(ev), cuerpo: resumen(ev) + (previo.detalles !== ev.detalles && ev.detalles ? ' · ' + ev.detalles : '') });
        }
    }
    for (const [id, ev] of Object.entries(antes)) {
        if (!agenda[id] && pendiente(ev, ahora)) lista.push({ id, tipo: 'anulado', titulo: '❌ Anulado: ' + nombre(ev), cuerpo: resumen(ev) });
    }
    return lista;
}

// Una revisión. Devuelve cuándo toca el próximo recordatorio.
async function revisar() {
    const ahora = Date.now();
    const { fecha: hoy, hora } = partesMadrid(ahora);
    const agenda = await leerAgenda(hoy);
    let estado = await leerEstado();
    if (!estado) {
        estado = { agenda, recordados: {} };
        await guardarEstado(estado);
        console.log('Primera vez: agenda guardada, sin avisar de lo que ya estaba.');
    }
    const original = JSON.stringify(estado);

    // Novedades (de 23:00 a 8:00 se guardan para la mañana)
    if (hora >= 8 && hora < 23) {
        const lista = novedades(estado.agenda, agenda, ahora);
        if (lista.length > 3) {
            await enviar({ tipo: 'varios', titulo: '📅 Agenda actualizada', cuerpo: `Hay ${lista.length} novedades en la agenda. Pulsa para verlas.`, etiqueta: 'agenda' });
        } else {
            for (const n of lista) {
                await enviar({ ...n, etiqueta: 'acto-' + n.id });
                // Si se acaba de avisar y ya faltan menos de 2 horas, no se repite
                const ev = agenda[n.id], t = ev && inicio(ev);
                if (t && t - ANTELACION <= ahora) estado.recordados[n.id] = ev.fecha + ' ' + ev.hora;
            }
        }
        estado.agenda = agenda;
        if (JSON.stringify(estado) !== original) await guardarEstado(estado);
    }

    // Recordatorios
    let proximo = Infinity;
    for (const [id, ev] of Object.entries(agenda)) {
        const t = inicio(ev), clave = ev.fecha + ' ' + ev.hora;
        if (t === null || t <= ahora || estado.recordados[id] === clave) continue;
        if (t - ANTELACION > ahora) { proximo = Math.min(proximo, t - ANTELACION); continue; }
        await enviar({ tipo: 'recordatorio', titulo: '⏰ Hoy a las ' + ev.hora + ': ' + nombre(ev), cuerpo: [ev.lugar, ev.detalles].filter(Boolean).join(' · ') || 'No faltes', etiqueta: 'acto-' + id });
        estado.recordados[id] = clave;
        await guardarEstado(estado);
    }
    for (const id of Object.keys(estado.recordados)) if (!agenda[id]) delete estado.recordados[id];
    return proximo;
}

if (process.env.PRUEBA === 'true') {
    await enviar({ tipo: 'prueba', titulo: '🔔 Prueba de avisos', cuerpo: 'Los avisos de la Banda Jesús Nazareno funcionan.', etiqueta: 'prueba' });
} else {
    const fin = Date.now() + ESPERA_MAXIMA;
    for (;;) {
        const proximo = await revisar();
        if (proximo > fin) break;
        const espera = Math.min(proximo - Date.now() + 1000, 5 * MIN);
        await new Promise((r) => setTimeout(r, Math.max(espera, 1000)));
    }
    console.log('Revisión terminada.');
}
