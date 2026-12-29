// =========================================================
// AFINADOR Y METRÓNOMO: para los músicos registrados y el administrador
// =========================================================
// El sonido se analiza en el propio móvil: no se graba ni se envía a ningún sitio.
var AF_NOTAS = ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Si♭', 'Si'];
var AF_COMPASES = [['2/4', 2], ['3/4', 3], ['4/4', 4], ['6/8', 6]];
var AF_RITMOS = [['Ordinario', 110, '2/4'], ['Lento', 65, '4/4']];

var af = { pestana: 'afinador', la: 440, tempo: 110, compas: '2/4', escucha: null, metro: null, golpes: [] };
try {
    var afGuardado = JSON.parse(localStorage.getItem('bandaAfinador')) || {};
    ['la', 'tempo', 'compas'].forEach(function(k) { if (afGuardado[k] !== undefined) af[k] = afGuardado[k]; });
} catch (err) {}

function afEl(id) { return document.getElementById(id); }
function afRecordar() {
    try { localStorage.setItem('bandaAfinador', JSON.stringify({ la: af.la, tempo: af.tempo, compas: af.compas })); } catch (err) {}
}

// Mientras sea false, todos ven la opción con un candado y solo entra el administrador.
// Con true, la opción sale solo a los músicos registrados y al administrador, sin candado.
var AF_ABIERTO = false;

function afPuedeEntrar() { return AF_ABIERTO ? puedeVerAsistencia() : esAdmin; }

function afMostrarOpcion() {
    var opcion = afEl('opcionAfinador'), puede = afPuedeEntrar();
    opcion.style.display = puede || !AF_ABIERTO ? 'flex' : 'none';
    opcion.classList.toggle('con-candado', !puede);
    opcion.setAttribute('aria-disabled', !puede);
    // Si el administrador sale de su sesión con el afinador abierto, se cierra
    if (!puede && afEl('modalAfinador').style.display === 'block') cerrarAfinador();
}

function pulsarAfinador() {
    if (afPuedeEntrar()) {
        cerrarMenu();
        abrirAfinador();
        return;
    }
    var candado = document.querySelector('#opcionAfinador .candado');
    candado.classList.remove('mover');
    void candado.offsetWidth;
    candado.classList.add('mover');
}

function abrirAfinador() {
    if (!afPuedeEntrar()) return;
    afEl('modalAfinador').style.display = 'block';
    afPintar();
    // Si el administrador ha desvinculado este móvil, se cierra. Sin conexión se puede usar igual.
    ptAcceso().catch(function(err) {
        if (err && err.code === 'permission-denied' && afEl('modalAfinador').style.display === 'block') {
            afParar();
            afEl('contenidoAfinador').innerHTML = '<div class="picar-mensaje"><div class="picar-icono">🎯</div><h3>Solo para músicos registrados</h3><p>Pica una vez en un acto y podrás usarlo.</p></div>';
        }
    });
}

function cerrarAfinador() {
    afParar();
    afEl('modalAfinador').style.display = 'none';
}

function afParar() {
    afPararEscucha();
    afPararMetro();
}

function afCambiar(p) {
    afParar();
    af.pestana = p;
    afPintar();
}

function afPintar() {
    var b = function(texto, accion, activa) { return '<button type="button" class="' + (activa ? 'activa' : '') + '" aria-pressed="' + !!activa + '" onclick="' + accion + '">' + texto + '</button>'; };
    var html = '<div class="historial-pestanas">' + b('🎯 Afinador', "afCambiar('afinador')", af.pestana === 'afinador') + b('🥁 Metrónomo', "afCambiar('metronomo')", af.pestana === 'metronomo') + '</div>';
    if (af.pestana === 'afinador') {
        html += '<div id="esferaAfinador" class="af-esfera">' + afEsfera() +
            '<div id="notaAfinador" class="af-nota" aria-live="polite">—</div><div id="textoAfinador" class="af-texto">Pulsa «Empezar» y toca una nota</div></div>' +
            '<button type="button" id="btnEscucha" class="btn-accion-principal af-principal" onclick="afAlternarEscucha()">🎤 Empezar</button>' +
            '<div class="picar-caja af-ajuste"><h3>Afinación: La = <span id="valorLa">' + af.la + '</span> Hz</h3><div class="af-fila">' + b('−', 'afLa(-1)') + b('440', 'afLa(0)') + b('+', 'afLa(1)') + '</div></div>';
    } else {
        html += '<div class="af-luces" id="lucesMetro"></div>' +
            '<div class="af-tempo"><button type="button" onclick="afTempo(-1)" aria-label="Más lento">−</button><div><strong id="valorTempo">' + af.tempo + '</strong><span>golpes por minuto</span></div><button type="button" onclick="afTempo(1)" aria-label="Más rápido">+</button></div>' +
            '<input type="range" id="barraTempo" class="af-barra" min="30" max="240" value="' + af.tempo + '" aria-label="Velocidad" oninput="afPonerTempo(+this.value)">' +
            '<button type="button" id="btnMetro" class="btn-accion-principal af-principal" onclick="afAlternarMetro()">▶ Empezar</button>' +
            '<div class="picar-caja af-ajuste"><h3>Marcha</h3><div class="af-fila" id="ritmosMetro">' + AF_RITMOS.map(function(r, i) { return b(r[0], 'afRitmo(' + i + ')', af.tempo === r[1] && af.compas === r[2]); }).join('') + '</div></div>' +
            '<div class="picar-caja af-ajuste"><h3>Compás</h3><div class="af-fila">' + AF_COMPASES.map(function(c) { return b(c[0], "afCompas('" + c[0] + "')", af.compas === c[0]); }).join('') + '</div></div>' +
            '<div class="picar-caja af-ajuste"><h3>¿No sabes la velocidad?</h3><div class="af-fila">' + b('👆 Toca aquí al ritmo', 'afToque()') + '</div></div>';
    }
    afEl('contenidoAfinador').innerHTML = html;
    if (af.pestana === 'metronomo') afLuces(-1);
}

// ---------- Afinador ----------
function afEsfera() {
    var s = '';
    for (var c = -50; c <= 50; c += 5) {
        var a = c * 1.2 * Math.PI / 180, r1 = c % 25 === 0 ? 104 : 112;
        s += '<path d="M' + (150 + 122 * Math.sin(a)).toFixed(1) + ' ' + (150 - 122 * Math.cos(a)).toFixed(1) + 'L' + (150 + r1 * Math.sin(a)).toFixed(1) + ' ' + (150 - r1 * Math.cos(a)).toFixed(1) +
            '" stroke="' + (Math.abs(c) <= 5 ? '#4ade80' : '#d99f38') + '" stroke-width="' + (c % 25 === 0 ? 4 : 2) + '" stroke-linecap="round"/>';
    }
    return '<svg viewBox="0 0 300 165" aria-hidden="true">' + s + '<text x="34" y="112" fill="#b9c6dc" font-size="15" text-anchor="middle">bajo</text><text x="266" y="112" fill="#b9c6dc" font-size="15" text-anchor="middle">alto</text>' +
        '<g id="agujaAfinador" class="af-aguja" style="transform: rotate(-60deg)"><path d="M147 150L150 38L153 150z" fill="#ffe08a"/></g><circle cx="150" cy="150" r="9" fill="#eab248"/></svg>';
}

function afLa(d) { af.la = d ? Math.max(430, Math.min(450, af.la + d)) : 440; afRecordar(); afEl('valorLa').textContent = af.la; }

// Frecuencia de la nota que suena (método YIN). Devuelve 0 si no hay una nota clara.
function afFrecuencia(x, muestreo) {
    var suma = 0, i, t;
    for (i = 0; i < x.length; i++) suma += x[i] * x[i];
    if (Math.sqrt(suma / x.length) < 0.004) return 0;
    var min = Math.floor(muestreo / 1700), max = Math.min(Math.floor(muestreo / 110), x.length >> 1), n = x.length - max;
    var d = new Float32Array(max + 1), acumulado = 0;
    d[0] = 1;
    for (t = 1; t <= max; t++) {
        var s = 0;
        for (i = 0; i < n; i++) { var dif = x[i] - x[i + t]; s += dif * dif; }
        acumulado += s;
        d[t] = acumulado ? s * t / acumulado : 1;
    }
    for (t = min; t < max; t++) {
        if (d[t] < 0.12) {
            while (t + 1 < max && d[t + 1] < d[t]) t++;
            var a = d[t - 1], b = d[t], c = d[t + 1], den = a - 2 * b + c;
            return muestreo / (t + (den ? (a - c) / (2 * den) : 0));
        }
    }
    return 0;
}

// Nota que suena y desviación en centésimas de semitono
function afNota(frec) {
    var m = 69 + 12 * Math.log2(frec / af.la), cerca = Math.round(m);
    return { nombre: AF_NOTAS[((cerca % 12) + 12) % 12], midi: cerca, cent: (m - cerca) * 100 };
}

function afAlternarEscucha() {
    if (af.escucha) return afPararEscucha();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return afSinMicro();
    var e = af.escucha = { ultimas: [], mudo: 0 };
    afEl('btnEscucha').textContent = '⏹ Parar';
    afEl('textoAfinador').textContent = 'Si te lo pide, permite el micrófono';
    e.vigia = setTimeout(function() { if (af.escucha === e && !e.flujo) afSinMicro({ name: 'SinRespuesta' }); }, 20000);
    var Ctx = window.AudioContext || window.webkitAudioContext;
    e.ctx = new Ctx();
    e.ctx.resume();
    // Primero sin los filtros del móvil (afinan peor). Si no los admite, con el micrófono normal.
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).catch(function(err) {
        if (af.escucha !== e) throw err;
        return new Promise(function(sigue) { setTimeout(sigue, 400); }).then(function() { return navigator.mediaDevices.getUserMedia({ audio: true }); });
    }).then(function(flujo) {
        if (af.escucha !== e) return flujo.getTracks().forEach(function(t) { t.stop(); });
        e.flujo = flujo;
        e.ctx.resume();
        var an = e.ctx.createAnalyser();
        an.fftSize = 4096;
        e.ctx.createMediaStreamSource(flujo).connect(an);
        var datos = new Float32Array(an.fftSize);
        afEl('textoAfinador').textContent = 'Toca una nota';
        afNoDormir(e);
        e.reloj = setInterval(function() {
            an.getFloatTimeDomainData(datos);
            // Un micrófono que funciona siempre da algo de ruido; todo a cero es que no llega sonido
            if (!e.oye && datos.some(function(v) { return v !== 0; })) e.oye = true;
            if (!e.oye && ++e.mudo > 45) return afSinMicro({ name: 'SinSonido' });
            afMostrar(e, afFrecuencia(datos, e.ctx.sampleRate));
        }, 90);
    }).catch(function(err) {
        console.log('Micrófono no disponible:', err);
        if (af.escucha === e) afSinMicro(err);
    });
}

function afMostrar(e, frec) {
    if (!frec) {
        e.silencio = (e.silencio || 0) + 1;
        if (e.silencio > 12) {
            e.ultimas = [];
            afEl('esferaAfinador').className = 'af-esfera';
            afEl('textoAfinador').textContent = 'Toca una nota';
        }
        return;
    }
    e.silencio = 0;
    // Se usa la mediana de las últimas medidas para que la aguja no tiemble
    e.ultimas.push(frec);
    if (e.ultimas.length > 5) e.ultimas.shift();
    var orden = e.ultimas.slice().sort(function(a, b) { return a - b; });
    var n = afNota(orden[orden.length >> 1]), c = Math.round(n.cent), bien = Math.abs(c) <= 5;
    afEl('esferaAfinador').className = 'af-esfera ' + (bien ? 'bien' : 'mal');
    afEl('notaAfinador').textContent = n.nombre;
    afEl('textoAfinador').textContent = bien ? '✅ Afinado' : (c < 0 ? 'Estás bajo ' : 'Estás alto ') + '(' + (c > 0 ? '+' : '−') + Math.abs(c) + ')';
    afEl('agujaAfinador').style.transform = 'rotate(' + (n.cent * 1.2).toFixed(1) + 'deg)';
}

function afPararEscucha() {
    var e = af.escucha;
    if (!e) return;
    af.escucha = null;
    clearInterval(e.reloj);
    clearTimeout(e.vigia);
    if (e.flujo) e.flujo.getTracks().forEach(function(t) { t.stop(); });
    e.ctx.close();
    if (e.pantalla) e.pantalla.release();
    if (!afEl('btnEscucha')) return;
    afEl('btnEscucha').textContent = '🎤 Empezar';
    afEl('esferaAfinador').className = 'af-esfera';
    afEl('notaAfinador').textContent = '—';
    afEl('textoAfinador').textContent = 'Pulsa «Empezar» y toca una nota';
    afEl('agujaAfinador').style.transform = 'rotate(-60deg)';
}

function afSinMicro(err) {
    var motivo = (err && err.name) || 'NoDisponible', texto = {
        NotAllowedError: 'El micrófono está bloqueado. Cierra la app del todo, ábrela y prueba otra vez.',
        NotReadableError: 'El permiso está dado, pero el móvil no deja abrir el micrófono. Cierra otras apps que lo usen y prueba otra vez.',
        SinSonido: 'El micrófono está abierto, pero no llega sonido.',
        SinRespuesta: 'El micrófono no responde.'
    }[motivo] || 'No se puede usar el micrófono.';
    afPararEscucha();
    afEl('textoAfinador').textContent = texto + ' (' + motivo + ')';
}

// Que no se apague la pantalla mientras se usa
function afNoDormir(o) {
    if (!navigator.wakeLock) return;
    navigator.wakeLock.request('screen').then(function(p) {
        if (o === af.escucha || o === af.metro) o.pantalla = p; else p.release();
    }).catch(function() {});
}

// ---------- Metrónomo ----------
function afPulsos() { return AF_COMPASES.filter(function(c) { return c[0] === af.compas; })[0][1]; }

function afLuces(activa) {
    var caja = afEl('lucesMetro');
    if (!caja) return;
    if (caja.children.length !== afPulsos()) {
        caja.innerHTML = '';
        for (var i = 0; i < afPulsos(); i++) caja.appendChild(document.createElement('span'));
    }
    Array.prototype.forEach.call(caja.children, function(l, i) { l.className = (i === 0 ? 'fuerte ' : '') + (i === activa ? 'encendida' : ''); });
}

function afPonerTempo(t) {
    af.tempo = Math.max(30, Math.min(240, Math.round(t)));
    afRecordar();
    afEl('valorTempo').textContent = af.tempo;
    afEl('barraTempo').value = af.tempo;
    Array.prototype.forEach.call(afEl('ritmosMetro').children, function(b, i) { b.className = af.tempo === AF_RITMOS[i][1] && af.compas === AF_RITMOS[i][2] ? 'activa' : ''; });
}
function afTempo(d) { afPonerTempo(af.tempo + d); }
function afCompas(c) { af.compas = c; afRecordar(); afRehacerMetro(); }
function afRitmo(i) { af.tempo = AF_RITMOS[i][1]; af.compas = AF_RITMOS[i][2]; afRecordar(); afRehacerMetro(); }
function afRehacerMetro() {
    var sonando = !!af.metro;
    afPararMetro();
    afPintar();
    if (sonando) afAlternarMetro();
}

// Se toca al ritmo y calcula la velocidad con los últimos toques
function afToque() {
    var t = performance.now();
    if (af.golpes.length && t - af.golpes[af.golpes.length - 1] > 2200) af.golpes = [];
    af.golpes.push(t);
    if (af.golpes.length > 6) af.golpes.shift();
    if (af.golpes.length > 1) afPonerTempo(60000 * (af.golpes.length - 1) / (t - af.golpes[0]));
}

function afAlternarMetro() {
    if (af.metro) return afPararMetro();
    var Ctx = window.AudioContext || window.webkitAudioContext, m = af.metro = { ctx: new Ctx(), pulso: 0, cola: [] };
    m.ctx.resume();
    m.siguiente = m.ctx.currentTime + 0.12;
    // Los golpes se programan un poco antes para que vayan exactos aunque el móvil esté ocupado
    m.reloj = setInterval(function() {
        while (m.siguiente < m.ctx.currentTime + 0.15) {
            afClic(m.ctx, m.siguiente, m.pulso === 0, af.compas === '6/8' && m.pulso === 3);
            m.cola.push({ t: m.siguiente, p: m.pulso });
            m.pulso = (m.pulso + 1) % afPulsos();
            m.siguiente += 60 / af.tempo;
        }
        while (m.cola.length && m.cola[0].t <= m.ctx.currentTime) afLuces(m.cola.shift().p);
    }, 25);
    afEl('btnMetro').textContent = '⏹ Parar';
    afNoDormir(m);
}

function afClic(ctx, t, fuerte, medio) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = fuerte ? 1760 : (medio ? 1320 : 980);
    g.gain.setValueAtTime(fuerte ? 0.5 : 0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + 0.07);
}

function afPararMetro() {
    var m = af.metro;
    if (!m) return;
    af.metro = null;
    clearInterval(m.reloj);
    m.ctx.close();
    if (m.pantalla) m.pantalla.release();
    if (afEl('btnMetro')) { afEl('btnMetro').textContent = '▶ Empezar'; afLuces(-1); }
}

document.addEventListener('visibilitychange', function() {
    // La ventana del permiso también oculta la página: mientras se espera, no se corta
    if (document.hidden && !(af.escucha && !af.escucha.flujo)) afParar();
});

afMostrarOpcion();
