// =========================================================
// PARTITURAS: el administrador las escribe; las ven los músicos registrados para picar
// =========================================================
// Cada voz es una lista de notas:
//   { p: 'C5' o 'r' (silencio), p2: segunda nota a la vez, d: 1|2|4|8|16|32, q: 1, 2 o 3 puntillos, t: tresillo, cp: silencio hasta el final del compás, a: alteración,
//     lg: ligada a la siguiente, si/sf: empieza/acaba ligadura, ac, st, ca: signos, dn: matiz, cr/dm: empieza a crecer/disminuir, rg: acaba el regulador,
//     ri/rf: repetición, c1/c2: casilla de 1ª o 2ª }
// Los compases no se guardan: se calculan al dibujar. Salvo en las copias exactas de una hoja, que llevan sus barras:
//     fc: aquí acaba el compás, cuadre o no, sl: aquí acaba el pentagrama en la hoja, bf: barra final, fin: pone FIN,
//     oc: hueco que no se ve, mr: compases de silencio juntos, sn: tresillo sin el 3 escrito, ub: la barra de corcheas sigue, cb: se corta aquí,
//     cf: aquí acaba la casilla, tx: texto escrito a mano debajo (encima si empieza por ^),
//     bi: doble barra al empezar (2 = gruesa y fina), db: el compás acaba en doble barra, bg: acaba en barra gruesa y fina
// y en la marcha, cc: compás escrito como C, sinTempo: la velocidad no viene en la hoja
var PT_REDONDA = 192; // para que quepan justos puntillos y tresillos
var PT_VALORES = [192, 144, 96, 72, 48, 36, 24, 18, 12, 9, 6];
var PT_VOCES = ['2ª voz', '3ª voz', '4ª voz'];
var PT_TIPOS = [['ordinario', 'Ordinario'], ['lento', 'Lento']];
var PT_MIN = 25, PT_MAX = 45; // de Sol grave a Fa sobreagudo
// Tres filas de teclas; la del medio empieza en Sol, como tocan las cornetas
var PT_TECLADOS = [[25, 'Grave'], [32, 'Medio'], [39, 'Agudo']];
var PT_LETRAS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
var PT_NOMBRES = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
var PT_FIGURAS = [[1, 'Redonda'], [2, 'Blanca'], [4, 'Negra'], [8, 'Corchea'], [16, 'Semicorchea'], [32, 'Fusa']];
var PT_COMPASES = ['2/4', '3/4', '4/4', '2/2', '3/8', '6/8', '9/8', '12/8'];
var PT_TONOS = [['C', 'Sin alteraciones'], ['G', '1 sostenido'], ['D', '2 sostenidos'], ['A', '3 sostenidos'], ['F', '1 bemol'], ['Bb', '2 bemoles'], ['Eb', '3 bemoles'], ['Ab', '4 bemoles'], ['Db', '5 bemoles']];
var PT_ALTERADAS = { C: '', G: 'F', D: 'FC', A: 'FCG', F: 'B', Bb: 'BE', Eb: 'BEA', Ab: 'BEAD', Db: 'BEADG' };
var PT_MATICES = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];

var pt = { lista: [], id: null, m: null, voz: 0, sel: -1, cursor: -1, editando: false, cambios: false, atras: [], adelante: [], dibujo: null,
    figura: 4, puntillo: 0, tresillo: false, alt: '', teclado: 1, sonido: null, datosAbiertos: true, tipo: 'ordinario' };

function ptEl(id) { return document.getElementById(id); }
function ptCopia(o) { return JSON.parse(JSON.stringify(o)); }
function ptVoz() { return pt.m.voces[pt.voz]; }

// ---------- Medidas ----------
function ptNominal(n) { return PT_REDONDA / n.d * (n.q === 3 ? 1.875 : n.q === 2 ? 1.75 : n.q ? 1.5 : 1); }
function ptDuracion(n) { return ptNominal(n) * (n.t ? 2 / 3 : 1); }
function ptCompas(m) {
    var c = m.compas.split('/');
    var total = +c[0] * PT_REDONDA / +c[1];
    return { total: total, pulso: +c[1] === 8 && +c[0] % 3 === 0 ? 72 : PT_REDONDA / Math.min(+c[1], 4) };
}

// Reparte las notas en compases. Si una no cabe, se parte en dos ligadas.
function ptExacta(notas) { return notas.some(function(n) { return n.fc; }); }

function ptRepartirExacta(notas, m) {
    var medida = ptCompas(m), compases = [], piezas = [], pos = 0;
    notas.forEach(function(n, i) {
        var dur = n.oc ? 0 : n.mr ? n.mr * medida.total : ptDuracion(n);
        piezas.push({ i: i, u: ptNominal(n), ini: pos, dur: dur, primera: true, ultima: true });
        pos += dur;
        if (!n.fc && i < notas.length - 1) return;
        // Lo que falte no se dibuja, pero al escuchar se espera
        compases.push({ piezas: piezas, lleno: !!n.fc, total: medida.total, falta: n.fc ? Math.max(0, medida.total - pos) : 0 });
        piezas = [];
        pos = 0;
    });
    return { compases: compases, hueco: 0, medida: medida, exacta: true };
}

function ptRepartir(notas, m) {
    if (ptExacta(notas)) return ptRepartirExacta(notas, m);
    var c = ptCompas(m), cabe = m.anacrusa || c.total, compases = [], actual = [], pos = 0;
    function cerrar() { compases.push({ piezas: actual, lleno: true, total: cabe }); actual = []; pos = 0; cabe = c.total; }
    notas.forEach(function(n, i) {
        var queda = ptDuracion(n);
        if (n.t) {
            if (pos && pos + queda > cabe) cerrar();
            actual.push({ i: i, u: ptNominal(n), ini: pos, dur: queda, primera: true, ultima: true });
            pos += queda;
            if (pos >= cabe) cerrar();
            return;
        }
        var primera = true, entera = queda;
        if (n.cp) {
            // Silencio hasta el final del compás
            queda = entera = cabe - pos;
            if (!pos && cabe === c.total) {
                actual.push({ i: i, u: queda, ini: 0, dur: queda, primera: true, ultima: true });
                pos = cabe;
                return cerrar();
            }
        }
        while (queda > 0) {
            var trozo = Math.min(queda, cabe - pos), u = trozo;
            if (!(n.q >= 2 && trozo === entera) && PT_VALORES.indexOf(u) === -1) u = PT_VALORES.filter(function(v) { return v <= trozo; })[0] || trozo;
            queda -= u;
            actual.push({ i: i, u: u, ini: pos, dur: u, primera: primera, ultima: queda <= 0 });
            primera = false;
            pos += u;
            if (pos >= cabe) cerrar();
        }
    });
    var abierto = actual.length > 0;
    if (abierto) compases.push({ piezas: actual, lleno: false, total: cabe, falta: cabe - pos });
    return { compases: compases, hueco: abierto ? cabe - pos : 0, medida: c };
}

// ---------- Dibujo ----------
function ptAltura(p, a) {
    var o = +p.slice(1), l = p[0];
    var s = o >= 5 ? l.toLowerCase() + "'".repeat(o - 5) : l + ','.repeat(4 - o);
    return ({ '#': '^', b: '_', n: '=' }[a] || '') + s;
}

function ptAbc(m, voz, porLinea, paraEditar, papel) {
    var r = ptRepartir(voz.notas, m), mapa = [];
    var s = 'X:1\nM:' + (m.cc ? (m.cc === 2 ? 'C|' : 'C') : m.compas) + '\nL:1/32\n' + (papel || m.sinTempo ? '' : 'Q:1/4=' + m.tempo + '\n') + 'K:' + m.tono + '\n' +
        (papel ? 'V:1 name="' + voz.nombre.toUpperCase().replace(/["\\]/g, '') + '"\n' : '');
    var largo = function(u) { return u % 6 ? (u / 3) + '/2' : (u === 6 ? '' : String(u / 6)); };
    var enTresillo = 0, regulador = '';

    // Varios compases seguidos en silencio se dibujan juntos, con su número. Al editar salen uno a uno
    function vacio(c) {
        var n = !r.exacta && c && c.lleno && c.piezas.length === 1 && voz.notas[c.piezas[0].i];
        return !!n && n.p === 'r' && c.piezas[0].dur === r.medida.total && !['ri', 'rf', 'c1', 'c2', 'dn', 'ca', 'rg'].some(function(x) { return n[x]; });
    }
    var juntos = 0, vistos = 0;

    r.compases.forEach(function(c, k) {
        if (juntos > 0 && --juntos) return;
        vistos++;
        if (!paraEditar && vacio(c)) {
            for (juntos = 1; vacio(r.compases[k + juntos]);) juntos++;
            if (juntos > 1) {
                mapa.push({ i: c.piezas[0].i, ini: s.length, fin: s.length + 1 + String(juntos).length });
                s += 'Z' + juntos + (k + juntos === r.compases.length ? '|]' : '|') + (vistos % porLinea === 0 ? '\n' : '');
                return;
            }
            juntos = 0;
        }
        var notas = c.piezas.map(function(p) { return voz.notas[p.i]; });
        var tiene = function(x) { return notas.some(function(n) { return n[x]; }); };
        if (tiene('bi')) s += notas[0].bi === 2 ? '[|' : '||';
        if (tiene('ri')) s += '|:';
        if (tiene('c1')) s += '[1 ';
        else if (tiene('c2')) s += '[2 ';
        c.piezas.forEach(function(p, j) {
            var n = voz.notas[p.i], ini = s.length;
            if (n.t && !n.sn && !enTresillo) {
                enTresillo = 1;
                while (enTresillo < 3 && c.piezas[j + enTresillo] && voz.notas[c.piezas[j + enTresillo].i].t) enTresillo++;
                s += enTresillo === 3 ? '(3' : '(3:2:' + enTresillo;
            }
            if (n.fin) s += '"_FIN"';
            // Los nombres de las notas escritos a mano no se enseñan, tampoco en las marchas ya guardadas
            if (n.tx && !/^\^?(DO|R[EÉ]|MI|FA|SOL|LA|SI)$/i.test(n.tx)) s += (n.tx[0] === '^' ? '"' : '"_') + String(n.tx).replace(/["\\\n]/g, '') + '"';
            if (p.primera) {
                if (n.dn) s += '!' + n.dn + '!';
                if (n.ac) s += '!>!';
                if (n.st) s += '.';
                if (n.ca) s += '!fermata!';
                if (regulador && (n.rg || n.cr || n.dm)) { s += '!' + regulador + ')!'; regulador = ''; }
                if (n.cr || n.dm) { regulador = n.cr ? '<' : '>'; s += '!' + regulador + '(!'; }
                if (n.si) s += '(';
            }
            if (n.mr) s += 'Z' + n.mr;
            else s += (n.oc ? 'x' : n.p === 'r' ? 'z' : n.p2 ? '[' + ptAltura(n.p, p.primera ? n.a : '') + ptAltura(n.p2) + ']' : ptAltura(n.p, p.primera ? n.a : '')) + largo(p.u);
            if (n.p !== 'r' && (n.lg && p.ultima || !p.ultima)) s += '-';
            if (p.ultima && n.sf) s += ')';
            mapa.push({ i: p.i, ini: ini, fin: s.length });
            if (enTresillo) enTresillo--;
            var fin = p.ini + p.dur;
            var sigue = c.piezas[j + 1] && voz.notas[c.piezas[j + 1].i];
            // Un silencio corta la barra que une las corcheas
            if (n.cb || !n.ub && (p.u >= 48 || n.p === 'r' && !n.t || sigue && sigue.p === 'r' && !sigue.t || Math.abs(fin / r.medida.pulso - Math.round(fin / r.medida.pulso)) < 0.001)) s += ' ';
        });
        if (!c.lleno && c.falta > 0) {
            // Hueco invisible hasta completar el compás
            var f = c.falta;
            PT_VALORES.forEach(function(v) { while (f >= v) { s += 'x' + largo(v); f -= v; } });
        }
        var final = k === r.compases.length - 1 && !paraEditar;
        // Una repetición que empieza justo detrás ya cierra la casilla
        var sigueRep = r.compases[k + 1] && r.compases[k + 1].piezas.some(function(p) { return voz.notas[p.i].ri; });
        if (r.exacta) s += tiene('rf') ? ':|' : tiene('bf') || tiene('fin') ? '|]' : tiene('db') ? '||' : tiene('bg') ? '[|' : c.lleno ? (tiene('cf') ? (sigueRep ? '' : '[|]|') : '|') : '';
        else s += tiene('rf') ? ':|' : (final ? '|]' : '|');
        // Sin número de compases por línea se usan los pentagramas de la hoja
        if (porLinea ? vistos % porLinea === 0 : tiene('sl')) s += '\n';
    });
    if (paraEditar && !r.exacta || !r.compases.length) {
        // Compases vacíos para seguir escribiendo
        var k = r.compases.length, n = porLinea - k % porLinea;
        if (r.hueco === 0 || !k) for (var v = 0; v < n; v++) s += 'x' + largo(r.medida.total) + '|';
    }
    return { abc: s.trimEnd() + '\n', mapa: mapa };
}

function ptComoLaHoja() { return ptVoz().notas.some(function(n) { return n.sl; }); }

// Ancho que pide el pentagrama más lleno de la hoja
function ptAnchoHoja() {
    var mayor = 0, este = 0;
    ptVoz().notas.forEach(function(n) {
        este += n.mr ? 70 : n.d >= 8 ? 21 : 26;
        if (n.fc) este += 14;
        if (n.sl) { mayor = Math.max(mayor, este); este = 0; }
    });
    return Math.max(mayor, este) + 90;
}

function ptDibujar() {
    var caja = ptEl('hojaPartitura');
    if (!caja) return;
    var ancho = caja.clientWidth;
    // Las copias exactas se ven con los pentagramas de la hoja, reducidos si no caben. Al editar van más grandes
    var hoja = !pt.editando && ptComoLaHoja(), largo = Math.max(ancho - 24, hoja ? ptAnchoHoja() : 240);
    var a = ptAbc(pt.m, ptVoz(), hoja ? 0 : ancho < 520 ? 2 : (ancho < 800 ? 3 : 4), pt.editando);
    var tune = ABCJS.renderAbc(caja, a.abc, { add_classes: true, staffwidth: largo, paddingleft: 8, paddingright: 8, paddingtop: 4, paddingbottom: 10,
        format: { stretchlast: 1, notespacingfactor: 1 } })[0];
    if (hoja) {
        var svg = caja.querySelector('svg'), w = +svg.getAttribute('width'), h = +svg.getAttribute('height');
        svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        svg.setAttribute('width', ancho);
        svg.setAttribute('height', h * ancho / w);
        caja.style.height = 'auto';
    }
    pt.dibujo = { notas: [], lineas: [] };
    tune.lines.forEach(function(linea) {
        (linea.staff || []).forEach(function(st) {
            st.voices[0].forEach(function(e) {
                if (e.el_type !== 'note' || !e.abselem || !e.abselem.elemset || !e.abselem.elemset[0]) return;
                var x = a.mapa.filter(function(m) { return m.ini < e.endChar && m.fin > e.startChar; })[0];
                if (x) pt.dibujo.notas.push({ i: x.i, el: e.abselem.elemset[0] });
            });
        });
    });
    pt.dibujo.lineas = Array.prototype.slice.call(caja.querySelectorAll('g.abcjs-staff'));
    ptMarcar();
}

function ptMarcar() {
    if (!pt.dibujo) return;
    pt.dibujo.notas.forEach(function(n) {
        n.el.classList.toggle('pt-elegida', pt.editando && n.i === pt.sel);
        n.el.classList.toggle('pt-cursor', pt.editando && pt.sel === -1 && n.i === pt.cursor && pt.cursor < ptVoz().notas.length - 1);
    });
}

// Tocar en el pentagrama: sobre una nota la elige; en un hueco escribe una nota a esa altura
function ptTocar(e) {
    if (!pt.editando || !pt.dibujo) return;
    var x = e.clientX, y = e.clientY, mejor = null;
    pt.dibujo.notas.forEach(function(n) {
        var b = n.el.getBoundingClientRect();
        if (x < b.left - 6 || x > b.right + 6 || y < b.top - 8 || y > b.bottom + 8) return;
        var dist = Math.abs(x - (b.left + b.right) / 2);
        if (!mejor || dist < mejor.dist) mejor = { i: n.i, dist: dist };
    });
    if (mejor) return ptElegir(mejor.i);

    var linea = null;
    pt.dibujo.lineas.forEach(function(g) {
        var b = g.getBoundingClientRect(), dist = Math.max(b.top - y, y - b.bottom, 0);
        if (dist < 28 && (!linea || dist < linea.dist)) linea = { b: b, dist: dist };
    });
    if (!linea) return;
    // Detrás de la última nota que quede a la izquierda (o en líneas anteriores)
    var tras = -1;
    pt.dibujo.notas.forEach(function(n) {
        var b = n.el.getBoundingClientRect(), mismo = b.bottom > linea.b.top - 30 && b.top < linea.b.bottom + 30;
        if (mismo ? b.left < x : b.bottom <= linea.b.top) tras = Math.max(tras, n.i);
    });
    var grado = Math.round((linea.b.bottom - y) / (linea.b.height / 8)); // 0 = Mi de la primera línea
    var p = ptDeAbs(Math.max(PT_MIN, Math.min(4 * 7 + 2 + grado, PT_MAX)));
    pt.cursor = tras;
    ptEscribir(p);
}

// ---------- Editar ----------
function ptGuardarPaso() {
    pt.atras.push(JSON.stringify(pt.m));
    if (pt.atras.length > 100) pt.atras.shift();
    pt.adelante = [];
    pt.cambios = true;
}

function ptTrasCambio() {
    try { localStorage.setItem('bandaBorrador', JSON.stringify({ id: pt.id, m: pt.m })); } catch (err) {}
    ptPintarMandos();
    ptDibujar();
}

function ptEscribir(p, resto) {
    var notas = ptVoz().notas;
    if (pt.sel >= 0 && p !== 'r') {
        // Con una nota elegida, se cambia su altura
        ptGuardarPaso();
        notas[pt.sel].p = p;
        delete notas[pt.sel].p2;
        delete notas[pt.sel].a;
        if (pt.alt) notas[pt.sel].a = pt.alt;
        ptSonar(notas[pt.sel]);
        return ptTrasCambio();
    }
    ptGuardarPaso();
    var n = { p: p, d: pt.figura };
    if (pt.puntillo && ptPuedePuntillo()) n.q = pt.puntillo;
    if (pt.tresillo) { n.t = 1; delete n.q; }
    if (pt.alt && p !== 'r') n.a = pt.alt;
    if (resto) n = { p: 'r', d: 1, cp: 1 };
    if (pt.sel >= 0) pt.cursor = pt.sel;
    if (pt.cursor >= notas.length || pt.cursor < -1) pt.cursor = notas.length - 1;
    notas.splice(pt.cursor + 1, 0, n);
    pt.cursor++;
    pt.sel = -1;
    pt.alt = '';
    pt.puntillo = 0; // el puntillo vale para una sola nota
    ptSonar(n);
    ptTrasCambio();
    if (pt.cursor === notas.length - 1) {
        var ultima = pt.dibujo.notas[pt.dibujo.notas.length - 1];
        if (ultima && ultima.el.getBoundingClientRect().bottom > ptEl('mandosPartitura').getBoundingClientRect().top - 20) {
            window.scrollBy({ top: 90, behavior: 'smooth' });
        }
    }
}

function ptAbs(p) { return +p.slice(1) * 7 + PT_LETRAS.indexOf(p[0]); }
function ptDeAbs(a) { return PT_LETRAS[a % 7] + Math.floor(a / 7); }

function ptElegir(i) {
    if (pt.sel === i) return ptSoltar();
    var n = ptVoz().notas[i];
    pt.sel = i;
    pt.cursor = i;
    pt.figura = n.d;
    pt.puntillo = n.q || 0;
    pt.tresillo = !!n.t;
    pt.alt = n.a || '';
    if (n.p !== 'r') pt.teclado = Math.max(0, Math.min(2, Math.floor((ptAbs(n.p) - PT_MIN) / 7)));
    ptSonar(n);
    ptPintarMandos();
    ptMarcar();
}

function ptSoltar() {
    pt.sel = -1;
    pt.cursor = ptVoz().notas.length - 1;
    pt.puntillo = 0;
    pt.tresillo = false;
    pt.alt = '';
    ptPintarMandos();
    ptMarcar();
}

function ptSeguirAqui() {
    pt.cursor = pt.sel;
    pt.sel = -1;
    pt.alt = '';
    ptPintarMandos();
    ptMarcar();
}

function ptBorrar() {
    var notas = ptVoz().notas, i = pt.sel >= 0 ? pt.sel : Math.min(pt.cursor, notas.length - 1);
    if (i < 0) return;
    ptGuardarPaso();
    notas.splice(i, 1);
    pt.sel = -1;
    pt.cursor = i - 1;
    ptTrasCambio();
}

function ptMover(pasos) {
    var n = ptVoz().notas[pt.sel];
    if (!n || n.p === 'r') return;
    var abs = ptAbs(n.p) + pasos;
    if (abs < PT_MIN || abs > PT_MAX) return;
    var otra = n.p2 ? ptAbs(n.p2) + pasos : abs;
    if (otra < PT_MIN || otra > PT_MAX) return;
    ptGuardarPaso();
    if (n.p2) n.p2 = ptDeAbs(otra);
    n.p = ptDeAbs(abs);
    delete n.a;
    pt.alt = '';
    ptSonar(n);
    ptTrasCambio();
}

function ptPonerFigura(d) {
    pt.figura = d;
    if (!ptPuedePuntillo()) pt.puntillo = 0;
    ptAplicarDuracion();
}
// Cada toque: un puntillo, dos, tres, ninguno (las figuras cortas admiten menos)
function ptMaxPuntillos(d) { return d < 8 ? 3 : d < 16 ? 2 : d < 32 ? 1 : 0; }
function ptPuedePuntillo() { return ptMaxPuntillos(pt.figura) > 0; }
function ptPonerPuntillo() {
    pt.puntillo = (pt.puntillo + 1) % (ptMaxPuntillos(pt.figura) + 1);
    if (pt.puntillo) pt.tresillo = false;
    ptAplicarDuracion();
}
function ptPonerTresillo() { pt.tresillo = !pt.tresillo; if (pt.tresillo) pt.puntillo = 0; ptAplicarDuracion(); }
function ptAplicarDuracion() {
    var n = ptVoz().notas[pt.sel];
    if (!n) return ptPintarMandos();
    ptGuardarPaso();
    n.d = pt.figura;
    delete n.cp;
    pt.puntillo = Math.min(pt.puntillo, ptMaxPuntillos(n.d));
    if (pt.puntillo) n.q = pt.puntillo; else delete n.q;
    if (pt.tresillo) n.t = 1; else delete n.t;
    ptTrasCambio();
}

function ptPonerAlteracion(a) {
    pt.alt = pt.alt === a ? '' : a;
    var n = ptVoz().notas[pt.sel];
    if (!n || n.p === 'r') return ptPintarMandos();
    ptGuardarPaso();
    if (pt.alt) n.a = pt.alt; else delete n.a;
    ptSonar(n);
    ptTrasCambio();
}

// Signos: se ponen en la nota elegida o, si no hay, en la última escrita
function ptNotaActual() {
    var notas = ptVoz().notas;
    return notas[pt.sel >= 0 ? pt.sel : Math.min(pt.cursor, notas.length - 1)];
}
function ptSigno(s) {
    var n = ptNotaActual();
    if (!n) return;
    ptGuardarPaso();
    if (n[s]) delete n[s]; else n[s] = 1;
    if (s === 'c1') delete n.c2;
    if (s === 'c2') delete n.c1;
    if (s === 'cr') delete n.dm;
    if (s === 'dm') delete n.cr;
    ptTrasCambio();
}
function ptMatiz(v) {
    var n = ptNotaActual();
    if (!n) return;
    ptGuardarPaso();
    if (v) n.dn = v; else delete n.dn;
    ptTrasCambio();
}

function ptDeshacer(alReves) {
    var de = alReves ? pt.adelante : pt.atras, a = alReves ? pt.atras : pt.adelante;
    if (!de.length) return;
    a.push(JSON.stringify(pt.m));
    pt.m = JSON.parse(de.pop());
    pt.cambios = true;
    pt.voz = Math.min(pt.voz, pt.m.voces.length - 1);
    pt.sel = -1;
    pt.cursor = ptVoz().notas.length - 1;
    ptPintarHoja();
}

// ---------- Sonido ----------
function ptAudio() {
    if (!pt.audio) pt.audio = new (window.AudioContext || window.webkitAudioContext)();
    if (pt.audio.state === 'suspended') pt.audio.resume();
    return pt.audio;
}

function ptFrecuencia(p, a) {
    var midi = 12 * (+p.slice(1) + 1) + [0, 2, 4, 5, 7, 9, 11][PT_LETRAS.indexOf(p[0])] + (a === '#' ? 1 : a === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
}

function ptTono(ctx, salida, frec, t, dur, fuerza) {
    var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.value = frec;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(frec * 1.5, t);
    f.frequency.linearRampToValueAtTime(frec * 5, t + 0.05);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(fuerza, t + 0.02);
    g.gain.setValueAtTime(fuerza * 0.8, Math.max(t + 0.03, t + dur - 0.04));
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); f.connect(g); g.connect(salida);
    o.start(t); o.stop(t + dur + 0.02);
}

function ptSonar(n) {
    if (n.p === 'r' || pt.sonido) return;
    try {
        var ctx = ptAudio();
        ptTono(ctx, ctx.destination, ptFrecuencia(n.p, n.a || ptArmadura(n.p)), ctx.currentTime, 0.3, 0.12);
        if (n.p2) ptTono(ctx, ctx.destination, ptFrecuencia(n.p2, ptArmadura(n.p2)), ctx.currentTime, 0.3, 0.12);
    } catch (err) {}
}

function ptArmadura(p) {
    var t = pt.m.tono;
    return PT_ALTERADAS[t].indexOf(p[0]) === -1 ? '' : (['G', 'D', 'A'].indexOf(t) !== -1 ? '#' : 'b');
}

// Lista de piezas en el orden en que suenan, con las repeticiones y las casillas
function ptOrden(voz) {
    var comp = ptRepartir(voz.notas, pt.m).compases, orden = [], inicio = 0, vuelta = 1, i = 0;
    while (i < comp.length && orden.length < 2000) {
        var tiene = function(x) { return comp[i].piezas.some(function(p) { return voz.notas[p.i][x]; }); };
        if (tiene('ri') && vuelta === 1) inicio = i;
        if (vuelta === 2 && tiene('c1')) {
            // En la segunda vuelta se salta la 1ª casilla entera
            while (i < comp.length && !tiene('rf')) i++;
            i++; vuelta = 1; inicio = i;
            continue;
        }
        orden.push(comp[i]);
        if (tiene('rf')) {
            if (vuelta === 1) { vuelta = 2; i = inicio; continue; }
            vuelta = 1; inicio = i + 1;
        }
        i++;
    }
    return orden;
}

function ptEscuchar() {
    if (pt.sonido) return ptParar();
    var ctx = ptAudio(), salida = ctx.createGain();
    salida.connect(ctx.destination);
    var u = 60 / pt.m.tempo / 48, t0 = ctx.currentTime + 0.15, fin = t0;
    var todas = ptEl('todasLasVoces') && ptEl('todasLasVoces').checked;
    var luces = [];
    pt.m.voces.forEach(function(voz, k) {
        if (!todas && k !== pt.voz) return;
        var t = t0, fuerza = 0.14, viva = null, alteradas;
        ptOrden(voz).forEach(function(c) {
            alteradas = {};
            c.piezas.forEach(function(pz) {
                var n = voz.notas[pz.i], dur = pz.dur * u;
                if (pz.primera && n.dn) fuerza = { ppp: 0.03, pp: 0.05, p: 0.08, mp: 0.11, mf: 0.14, f: 0.19, ff: 0.24, fff: 0.3 }[n.dn];
                if (k === pt.voz) luces.push({ t: t, i: pz.i });
                if (n.p !== 'r') {
                    if (n.a) alteradas[n.p] = n.a;
                    var a = n.a || alteradas[n.p] || ptArmadura(n.p), v = fuerza * (n.ac && pz.primera ? 1.45 : 1);
                    // Las notas ligadas suenan como una sola
                    if (viva && viva.p === n.p && viva.p2 === n.p2) viva.dur += dur;
                    else viva = { p: n.p, p2: n.p2, f: ptFrecuencia(n.p, a), f2: n.p2 && ptFrecuencia(n.p2, alteradas[n.p2] || ptArmadura(n.p2)), t: t, dur: dur, v: v, st: n.st };
                    if (!(n.lg && pz.ultima || !pz.ultima)) {
                        ptTono(ctx, salida, viva.f, viva.t, viva.st ? viva.dur * 0.5 : Math.max(viva.dur * 0.94, 0.05), viva.v);
                        if (viva.f2) ptTono(ctx, salida, viva.f2, viva.t, viva.st ? viva.dur * 0.5 : Math.max(viva.dur * 0.94, 0.05), viva.v);
                        viva = null;
                    }
                }
                t += dur;
            });
            if (c.falta) t += c.falta * u;
        });
        if (viva) ptTono(ctx, salida, viva.f, viva.t, viva.dur, viva.v);
        fin = Math.max(fin, t);
    });
    if (fin === t0) return;
    pt.sonido = { salida: salida };
    ptBotonEscuchar();
    (function luz() {
        if (!pt.sonido || pt.sonido.salida !== salida) return;
        if (ctx.currentTime > fin + 0.1) return ptParar();
        var ahora = luces.filter(function(l) { return l.t <= ctx.currentTime; }).pop();
        if (pt.dibujo) pt.dibujo.notas.forEach(function(n) { n.el.classList.toggle('pt-sonando', !!ahora && n.i === ahora.i); });
        requestAnimationFrame(luz);
    })();
}

function ptParar() {
    if (!pt.sonido) return;
    pt.sonido.salida.disconnect();
    pt.sonido = null;
    if (pt.dibujo) pt.dibujo.notas.forEach(function(n) { n.el.classList.remove('pt-sonando'); });
    ptBotonEscuchar();
}

function ptBotonEscuchar() {
    var b = ptEl('btnEscuchar');
    if (b) b.textContent = pt.sonido ? '⏹ Parar' : '▶ Escuchar';
}

// ---------- Pantallas ----------
function ptPinta(html) { ptEl('contenidoPartituras').innerHTML = html; }

function abrirPartituras() {
    pt.buscar = '';
    mirarVersion();
    ptEl('modalPartituras').style.display = 'block';
    ptLista();
}

function cerrarPartituras() {
    if (pt.m && !ptSalirSeguro()) return;
    ptParar();
    if (pt.m) return ptLista();
    ptEl('modalPartituras').style.display = 'none';
}

function ptSalirSeguro() {
    if (pt.editando && pt.cambios && !confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) return false;
    if (pt.editando) try { localStorage.removeItem('bandaBorrador'); } catch (err) {}
    pt.cambios = false;
    return true;
}

// Por orden alfabético, sin contar comillas ni espacios del principio
function ptOrdenTitulo(x) { return String(x.m.titulo || '').replace(/^[^0-9A-Za-zÀ-ÿ]+/, ''); }

function ptLista() {
    pt.m = null; pt.id = null; pt.editando = false; pt.dibujo = null;
    ptFotoOlvidar();
    ptEl('tituloPartituras').textContent = 'Partituras';
    ptPinta('<p class="picar-ayuda">Cargando…</p>');
    Promise.all([ptAcceso().then(function() { return db.collection('partituras').get(); }), picarCargarScript('abcjs.js')]).then(function(r) {
        pt.lista = [];
        r[0].forEach(function(d) { pt.lista.push({ id: d.id, m: d.data() }); });
        pt.lista.sort(function(a, b) { return ptOrdenTitulo(a).localeCompare(ptOrdenTitulo(b), 'es', { sensitivity: 'base', numeric: true }); });
        if (!pt.m) ptPintarLista();
    }).catch(function(err) {
        console.error('Error cargando las partituras:', err);
        ptPinta('<div class="picar-mensaje"><div class="picar-icono">🎼</div><h3>No se han podido abrir</h3><p>' + (err.code === 'permission-denied' ?
            'Este móvil no está registrado. Pica una vez en un ensayo y te saldrán.' : 'Comprueba tu conexión y prueba otra vez.') + '</p>' + picarBoton('Probar otra vez', 'ptLista()') + '</div>');
    });
}

function ptPintarLista() {
    var borrador = null, nombres = PT_VOCES;
    try {
        borrador = esAdmin && JSON.parse(localStorage.getItem('bandaBorrador'));
        pt.miVoz = pt.miVoz || localStorage.getItem('bandaVoz');
    } catch (err) {}
    if (nombres.indexOf(pt.miVoz) === -1) pt.miVoz = nombres[0];
    var pestana = function(texto, activa, accion) { return '<button type="button" class="' + (activa ? 'activa' : '') + '" onclick="' + accion + '">' + esc(texto) + '</button>'; };
    ptPinta('<div class="pt-voces">' + nombres.map(function(n, i) { return pestana(n, n === pt.miVoz, 'ptElegirVoz(' + i + ')'); }).join('') + '</div>' +
        '<div class="historial-pestanas pt-tipos">' + PT_TIPOS.map(function(t) { return pestana(t[1], t[0] === pt.tipo, "pt.tipo = '" + t[0] + "'; ptPintarLista()"); }).join('') + '</div>' +
        (borrador ? '<button type="button" class="pt-borrador" onclick="ptRecuperar()">↩️ Seguir con «' + esc(borrador.m.titulo || 'sin título') + '», que no se guardó</button>' : '') +
        (esAdmin ? '<div class="pt-arriba">' + picarBoton('📷 Nueva desde una foto', 'ptFotoElegir(true)') + picarBoton('+ Nueva marcha', 'ptNueva()', 'btn-secundario') + picarBoton('📋 Pegar marchas', 'ptPegarAbrir()', 'btn-secundario') + ptFotoPreparadas() + '</div>' : '') +
        '<input type="search" class="picar-buscar" id="buscarPartitura" autocomplete="off" aria-label="Buscar marcha" placeholder="🔍 Buscar en ' + PT_TIPOS.filter(function(t) { return t[0] === pt.tipo; })[0][1] + '..." value="' + esc(pt.buscar || '') + '" oninput="ptBuscar()">' +
        '<div id="listaPartituras"></div>');
    ptBuscar();
}

function ptElegirVoz(i) {
    pt.miVoz = PT_VOCES[i];
    try { localStorage.setItem('bandaVoz', pt.miVoz); } catch (err) {}
    ptPintarLista();
}

function ptBuscar() {
    var caja = ptEl('listaPartituras'), buscar = ptEl('buscarPartitura');
    var q = buscar && buscar.value.trim() ? normalizarClaseTipo(buscar.value) : '';
    pt.buscar = buscar ? buscar.value : ''; // se conserva al cambiar de voz o de apartado
    caja.innerHTML = '';
    pt.lista.forEach(function(x) {
        if (x.m.tipo !== pt.tipo) return;
        if (q && normalizarClaseTipo((x.m.titulo || '') + ' ' + (x.m.autor || '')).indexOf(q) === -1) return;
        var k = PT_VOCES.indexOf(pt.miVoz), escrita = x.m.voces[k].notas.length > 0;
        // Cada marcha sale solo en las voces que tiene escritas. Si aún no tiene ninguna, el administrador la ve en todas para no perderla
        if (!escrita && !(esAdmin && x.m.voces.every(function(v) { return !v.notas.length; }))) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pt-ficha' + (escrita ? '' : ' pt-vacia');
        b.innerHTML = '<strong>' + esc(x.m.titulo) + '</strong><span>' + esc(x.m.autor || 'Autor sin indicar') + '</span>' + (escrita ? '' : '<small>Esta voz está sin escribir</small>');
        b.onclick = function() { ptAbrir(x.id, ptCopia(x.m), false, k); };
        caja.appendChild(b);
    });
    if (!caja.children.length) {
        caja.innerHTML = '<div class="picar-mensaje"><div class="picar-icono">🎼</div><h3>' + (q ? 'No hay ninguna con ese nombre' : 'Aún no hay marchas en esta voz') + '</h3><p>' + (q ? '' : esAdmin ? 'Para añadir esta voz a una marcha que ya tienes, ábrela en otra voz y pulsa «Editar». Si es nueva, pulsa «+ Nueva marcha».' : 'Cuando se añadan, saldrán en este apartado.') + '</p></div>';
    }
}

function ptAbrir(id, m, editar, voz) {
    pt.id = id; pt.m = m; pt.voz = voz || 0; pt.datosAbiertos = !m.titulo; pt.sel = -1; pt.editando = !!editar && esAdmin; pt.cambios = false; pt.atras = []; pt.adelante = [];
    pt.figura = 4; pt.puntillo = 0; pt.tresillo = false; pt.alt = ''; pt.teclado = 1;
    pt.cursor = ptVoz().notas.length - 1;
    ptPintarHoja();
    window.scrollTo(0, 1);
}

function ptNueva() {
    var lento = pt.tipo === 'lento', voces = PT_VOCES.map(function(n) { return { nombre: n, notas: [] }; });
    ptAbrir(null, { titulo: '', tipo: pt.tipo, subtitulo: lento ? 'Marcha lenta' : 'Marcha de ordinario', autor: '', arreglos: '', compas: lento ? '4/4' : '2/4', tempo: lento ? 65 : 110,
        tono: 'C', anacrusa: 0, voces: voces }, true, PT_VOCES.indexOf(pt.miVoz));
    ptEl('ptTitulo').focus();
}

function ptRecuperar() {
    var b = JSON.parse(localStorage.getItem('bandaBorrador'));
    ptAbrir(b.id, b.m, true);
    pt.cambios = true;
}

function ptOpciones(lista, valor) {
    return lista.map(function(o) {
        o = Array.isArray(o) ? o : [o, o];
        return '<option value="' + o[0] + '"' + (String(o[0]) === String(valor) ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
}

function ptPintarHoja() {
    var m = pt.m;
    ptEl('tituloPartituras').textContent = pt.editando ? (pt.id ? 'Editar marcha' : 'Nueva marcha') : 'Partitura';
    var html = '';
    if (pt.editando) {
        html += '<details class="pt-plegable"' + (pt.datosAbiertos ? ' open' : '') + ' ontoggle="if (this.isConnected) pt.datosAbiertos = this.open"><summary>Título, autor y compás</summary><div class="pt-datos">' +
            '<label class="pt-ancho">Apartado<select onchange="ptDato(\'tipo\', this.value)">' + ptOpciones(PT_TIPOS, m.tipo) + '</select></label>' +
            '<label class="pt-ancho">Título<input type="text" id="ptTitulo" maxlength="120" value="' + esc(m.titulo) + '" placeholder="Nombre de la marcha" oninput="ptDato(\'titulo\', this.value)"></label>' +
            '<label class="pt-ancho">Autor<input type="text" id="ptAutor" maxlength="120" value="' + esc(m.autor) + '" placeholder="Compositor" oninput="ptDato(\'autor\', this.value)"></label>' +
            '<label class="pt-ancho">Arreglos (opcional)<input type="text" maxlength="160" value="' + esc(m.arreglos) + '" oninput="ptDato(\'arreglos\', this.value)"></label>' +
            '<label class="pt-ancho">Texto de la izquierda (opcional)<input type="text" maxlength="160" value="' + esc(m.subtitulo) + '" oninput="ptDato(\'subtitulo\', this.value)"></label>' +
            '<label>Compás<select onchange="ptDato(\'compas\', this.value)">' + ptOpciones(PT_COMPASES, m.compas) + '</select></label>' +
            '<label>Velocidad (negras/min)<input type="number" min="30" max="220" value="' + m.tempo + '" onchange="ptDato(\'tempo\', Math.max(30, Math.min(220, +this.value || 90))); this.value = pt.m.tempo"></label>' +
            '<label>Armadura<select onchange="ptDato(\'tono\', this.value)">' + ptOpciones(PT_TONOS, m.tono) + '</select></label>' +
            '<label>Anacrusa<select onchange="ptDato(\'anacrusa\', +this.value)">' + ptOpciones([[0, 'No'], [12, '1 semicorchea'], [24, '1 corchea'], [36, '1 corchea con puntillo'], [48, '1 negra'], [72, '1 negra con puntillo'], [96, '2 negras']], m.anacrusa) + '</select></label></div><button type="button" class="btn-accion-principal picar-boton" onclick="ptIrANotas()">Escribir las notas ▸</button></details>';
    } else {
        html += '<div class="pt-portada"><h2>' + esc(m.titulo) + '</h2><p>' + esc(m.autor) + '</p>' + (m.arreglos ? '<p>Arreglos: ' + esc(m.arreglos) + '</p>' : '') + '</div>';
    }
    html += '<div class="pt-voces">' + m.voces.map(function(v, i) {
        if (!pt.editando && !esAdmin && !v.notas.length) return '';
        return '<button type="button" class="' + (i === pt.voz ? 'activa' : '') + '" onclick="ptCambiarVoz(' + i + ')">' + esc(v.nombre) + '</button>';
    }).join('') + '</div>';
    html += '<div class="pt-imprimir-titulo"><h1>' + esc(m.titulo) + '</h1><p><span>' + esc(m.subtitulo) + '</span><span>' + esc(m.autor) + (m.arreglos ? '<br>Arreglos: ' + esc(m.arreglos) : '') + '</span></p></div>' +
        (pt.editando ? ptFotoPanel() : '') + '<div id="hojaPartitura" class="pt-hoja"></div>' +
        '<div class="pt-acciones"><button type="button" id="btnEscuchar" class="btn-accion-principal" onclick="ptEscuchar()">▶ Escuchar</button>' +
        '<button type="button" class="btn-secundario" onclick="ptCompleta()">⛶ Pantalla completa</button>' +
        (m.voces.length > 1 ? '<label class="pt-todas"><input type="checkbox" id="todasLasVoces"> Todas las voces</label>' : '') +
        (pt.editando ? '<button type="button" class="btn-secundario" onclick="ptFotoElegir(false)">📷 Leer esta voz de una foto</button>' : '') + '</div>';
    if (pt.editando) {
        html += '<div id="mandosPartitura" class="pt-mandos"></div>';
    } else {
        html += '<div class="pt-acciones"><button type="button" class="btn-secundario" onclick="ptImprimir()">🖨️ Imprimir o PDF</button>' +
            (esAdmin ? '<button type="button" class="btn-secundario" onclick="ptEditar()">✏️ Editar</button><button type="button" class="btn-secundario" onclick="ptEliminar()">🗑️ Borrar</button>' : '') + '</div>';
    }
    ptPinta(html);
    ptEl('contenidoPartituras').classList.toggle('pt-editando', pt.editando);
    ptEl('hojaPartitura').addEventListener('click', ptTocar);
    ptPintarMandos();
    ptDibujar();
}

function ptIrANotas() {
    document.querySelector('.pt-plegable').open = false;
    window.scrollTo(0, 1);
}

function ptFiguraDibujo(d) {
    if (d === 1) return '<svg viewBox="0 0 24 34"><ellipse cx="12" cy="24" rx="7" ry="4.6" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
    var s = '<ellipse cx="9" cy="28" rx="5.6" ry="4" transform="rotate(-20 9 28)" ' + (d === 2 ? 'fill="none" stroke="currentColor" stroke-width="2.4"' : 'fill="currentColor"') + '/><path d="M14.2 27V4" stroke="currentColor" stroke-width="1.8"/>';
    for (var k = 0; k < Math.log2(d) - 2; k++) s += '<path d="M14.2 ' + (4 + k * 5) + 'c1 5 7 5 6 12-1-4-4-5-6-5z" fill="currentColor"/>';
    return '<svg viewBox="0 0 24 34">' + s + '</svg>';
}

function ptPintarMandos() {
    var caja = ptEl('mandosPartitura');
    if (!caja) return;
    var n = ptVoz().notas[pt.sel], act = ptNotaActual() || {};
    var on = function(x) { return x ? ' class="activa" aria-pressed="true"' : ''; };
    var b = function(texto, accion, activo, titulo) { return '<button type="button"' + on(activo) + ' onclick="' + accion + '"' + (titulo ? ' title="' + titulo + '" aria-label="' + titulo + '"' : '') + '>' + texto + '</button>'; };

    var enMedio = pt.cursor < ptVoz().notas.length - 1, mueve = n && n.p !== 'r';
    var html = '<div class="pt-estado"><span>' + (n ? '<strong>' + (n.p === 'r' ? 'Silencio elegido' : PT_NOMBRES[n.p[0]] + (n.p2 ? ' y ' + PT_NOMBRES[n.p2[0]] + ' elegidos' : ' elegido')) + '</strong>' :
        (enMedio ? '<strong>Escribiendo en medio</strong>' : 'Toca el pentagrama o las teclas')) + '</span>' +
        (mueve ? b('▲', 'ptMover(1)', false, 'Subir la nota') + b('▼', 'ptMover(-1)', false, 'Bajar la nota') : '') +
        (n ? b('Seguir aquí', 'ptSeguirAqui()') : '') + (n || enMedio ? b('Al final', 'ptSoltar()') : '') + '</div>';
    html += '<div class="pt-fila pt-figuras">' + PT_FIGURAS.map(function(f) { return b(ptFiguraDibujo(f[0]), 'ptPonerFigura(' + f[0] + ')', pt.figura === f[0], f[1]); }).join('') +
        b('<b class="pt-punto">' + '•'.repeat(pt.puntillo || 1) + '</b>', 'ptPonerPuntillo()', pt.puntillo, 'Puntillo') + b('<b>3</b>', 'ptPonerTresillo()', pt.tresillo, 'Tresillo') + '</div>';
    html += '<div class="pt-fila pt-teclas">' + [0, 1, 2, 3, 4, 5, 6].map(function(k) {
        var p = ptDeAbs(PT_TECLADOS[pt.teclado][0] + k);
        return b(PT_NOMBRES[p[0]], "ptEscribir('" + p + "')", n && n.p === p);
    }).join('') + '</div>';
    html += '<div class="pt-fila">' + PT_TECLADOS.map(function(t, k) { return b(t[1], 'pt.teclado = ' + k + '; ptPintarMandos()', pt.teclado === k); }).join('') +
        b('♯', "ptPonerAlteracion('#')", pt.alt === '#', 'Sostenido') + b('♭', "ptPonerAlteracion('b')", pt.alt === 'b', 'Bemol') + b('♮', "ptPonerAlteracion('n')", pt.alt === 'n', 'Becuadro') + '</div>';
    html += '<div class="pt-fila pt-fila-ancha">' + b('Silencio', "ptEscribir('r')", n && n.p === 'r' && !n.cp) + b('Resto del compás', "ptEscribir('r', true)", n && n.cp, 'Silencio hasta el final del compás') +
        b('⌫', 'ptBorrar()', false, 'Borrar') + b('↶', 'ptDeshacer()', false, 'Deshacer') + b('↷', 'ptDeshacer(true)', false, 'Rehacer') + '</div>';
    if (pt.signos) {
        html += '<div class="pt-signos">' + b('&gt; Acento', "ptSigno('ac')", act.ac) + b('· Picado', "ptSigno('st')", act.st) + b('Calderón', "ptSigno('ca')", act.ca) +
            b('Unir con la siguiente', "ptSigno('lg')", act.lg) + b('( Empieza ligadura', "ptSigno('si')", act.si) + b('Acaba ligadura )', "ptSigno('sf')", act.sf) +
            b('&lt; Crecer', "ptSigno('cr')", act.cr) + b('Disminuir &gt;', "ptSigno('dm')", act.dm) + b('Acaba regulador', "ptSigno('rg')", act.rg) +
            b('|: Empieza repetición', "ptSigno('ri')", act.ri) + b('Acaba repetición :|', "ptSigno('rf')", act.rf) + b('1ª vez', "ptSigno('c1')", act.c1) + b('2ª vez', "ptSigno('c2')", act.c2) +
            (ptExacta(ptVoz().notas) ? b('Fin de compás', "ptSigno('fc')", act.fc) : '') +
            '<label>Matiz <select onchange="ptMatiz(this.value)">' + ptOpciones([['', '—']].concat(PT_MATICES), act.dn || '') + '</select></label></div>';
    }
    html += '<div class="pt-fila">' + b('Signos ' + (pt.signos ? '▾' : '▸'), 'pt.signos = !pt.signos; ptPintarMandos()', pt.signos) +
        '<button type="button" id="btnGuardarPartitura" class="pt-guardar" onclick="ptGuardar()">💾 Guardar</button></div>';
    caja.innerHTML = html;
}

function ptDato(campo, valor) {
    if (['titulo', 'autor', 'arreglos', 'subtitulo'].indexOf(campo) === -1) ptGuardarPaso();
    pt.m[campo] = valor;
    if (campo === 'compas') delete pt.m.cc;
    if (campo === 'tempo') delete pt.m.sinTempo;
    pt.cambios = true;
    ptTrasCambio();
}

function ptCambiarVoz(i) {
    ptParar();
    pt.voz = i;
    pt.sel = -1;
    pt.cursor = ptVoz().notas.length - 1;
    ptPintarHoja();
}

function ptEditar() {
    ptAbrir(pt.id, pt.m, true, pt.voz);
}

function ptGuardar() {
    if (!esAdmin) return;
    if (!pt.m.titulo.trim()) {
        alert('Ponle un título a la marcha.');
        document.querySelector('.pt-plegable').open = true;
        ptEl('ptTitulo').focus();
        return;
    }
    var btn = ptEl('btnGuardarPartitura');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    var datos = ptCopia(pt.m), ref = pt.id ? db.collection('partituras').doc(pt.id) : db.collection('partituras').doc();
    datos.titulo = datos.titulo.trim();
    datos.autor = datos.autor.trim();
    datos.arreglos = datos.arreglos.trim();
    datos.actualizada = fechaHoyLocal();
    // Así, sin conexión, avisa en vez de quedarse esperando
    picarCrear(ref, datos).then(function() {
        try { localStorage.removeItem('bandaBorrador'); } catch (err) {}
        ptParar();
        pt.tipo = datos.tipo;
        ptAbrir(ref.id, datos, false, pt.voz);
    }).catch(function(err) {
        console.error('Error al guardar la partitura:', err);
        alert('No se ha podido guardar. Comprueba tu conexión; lo que has escrito sigue aquí.');
        ptPintarMandos();
    });
}

function ptEliminar() {
    if (!esAdmin || !confirm('¿Borrar «' + pt.m.titulo + '»? No se puede deshacer.')) return;
    db.collection('partituras').doc(pt.id).delete().then(ptLista).catch(function() { alert('No se ha podido borrar. Comprueba tu conexión.'); });
}

function ptImprimir() {
    ptParar();
    // En el papel caben más compases por línea si hay pocas notas
    var comp = ptRepartir(ptVoz().notas, pt.m).compases, media = ptVoz().notas.length / Math.max(comp.length, 1);
    var a = ptAbc(pt.m, ptVoz(), ptComoLaHoja() ? 0 : media <= 3 ? 6 : (media <= 5 ? 5 : 4), false, true);
    ABCJS.renderAbc(ptEl('hojaPartitura'), a.abc, { staffwidth: 700, responsive: 'resize', format: { stretchlast: 1 } });
    pt.dibujo = null;
    setTimeout(function() { window.print(); }, 60);
}
// ---------- Pantalla completa ----------
// La partitura entera de una vez, tan grande como quepa. «Ampliar» la pone a lo ancho, para deslizar.
var ptGrande = null;
function ptCompleta() {
    if (ptGrande || !ptVoz().notas.length) return;
    ptParar();
    var caja = document.createElement('div');
    caja.className = 'pt-completa';
    caja.setAttribute('role', 'dialog');
    caja.setAttribute('aria-label', 'Partitura en pantalla completa');
    caja.innerHTML = '<div class="pt-completa-barra"><strong>' + esc(pt.m.titulo || 'Sin título') + '<small>' + esc(ptVoz().nombre) + '</small></strong>' +
        '<button type="button" id="ptAmpliar" onclick="ptCompletaAmpliar()">Ampliar</button><button type="button" id="ptCompletaCerrar" onclick="ptCompletaCerrar()">✕ Cerrar</button></div>' +
        '<div class="pt-completa-hoja"><div></div></div>';
    // Que el gesto contra la recarga de la página no impida deslizar aquí
    caja.addEventListener('touchmove', function(e) { e.stopPropagation(); }, { passive: true });
    document.body.appendChild(caja);
    ptGrande = { caja: caja, ampliada: false, entro: false, luz: null };
    try { history.pushState({ ptCompleta: 1 }, ''); } catch (err) {}
    if (caja.requestFullscreen) caja.requestFullscreen().then(function() { if (ptGrande) ptGrande.entro = true; }).catch(function() {});
    // La pantalla no se apaga mientras se toca
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function(l) { if (ptGrande && ptGrande.caja === caja) ptGrande.luz = l; else l.release(); }).catch(function() {});
    ptCompletaDibujar();
    ptEl('ptCompletaCerrar').focus({ preventScroll: true });
}

function ptCompletaDibujar() {
    if (!ptGrande) return;
    var marco = ptGrande.caja.querySelector('.pt-completa-hoja'), hoja = marco.firstChild, ancho = marco.clientWidth - 12, alto = marco.clientHeight - 8;
    if (ancho < 50 || alto < 50) return;
    var notas = ptVoz().notas, total = ptRepartir(notas, pt.m).compases.length, porCompas = 34 + 26 * notas.length / total, mejor = null;
    function pinta(n, largo) {
        ABCJS.renderAbc(hoja, ptAbc(pt.m, ptVoz(), n, false).abc, { staffwidth: largo, paddingleft: 4, paddingright: 4, paddingtop: 2, paddingbottom: 6, format: { stretchlast: 1 } });
        var svg = hoja.querySelector('svg');
        return { svg: svg, w: +svg.getAttribute('width'), h: +svg.getAttribute('height') };
    }
    if (ptGrande.ampliada) {
        var e = Math.max(1.15, Math.min(1.7, ancho / 420)), n = Math.max(1, Math.floor((ancho / e - 60) / porCompas));
        mejor = { n: n, largo: ancho / e - 8 };
    } else if (ptComoLaHoja()) {
        // Copia exacta: los mismos pentagramas que en la hoja
        for (var g = 500; g <= 1500; g += 100) {
            var q = pinta(0, g), cabe = Math.min(ancho / q.w, alto / q.h, 2.6);
            if (!mejor || cabe > mejor.escala) mejor = { n: 0, escala: cabe, largo: Math.max(g, ancho / cabe - 8) };
        }
        ptEl('ptAmpliar').hidden = mejor.escala >= 1.15;
    } else {
        for (var k = 1; k <= Math.min(total, 16); k++) {
            var r = pinta(k, 60 + k * porCompas), escala = Math.min(ancho / r.w, alto / r.h, 2.6);
            if (!mejor || escala > mejor.escala) mejor = { n: k, escala: escala, largo: ancho / escala - 8 };
        }
        // Si entera ya se lee bien, no hace falta ampliar
        ptEl('ptAmpliar').hidden = mejor.escala >= 1.15;
    }
    var f = pinta(mejor.n, mejor.largo), s = ptGrande.ampliada ? ancho / f.w : Math.min(ancho / f.w, alto / f.h);
    f.svg.setAttribute('viewBox', '0 0 ' + f.w + ' ' + f.h);
    f.svg.setAttribute('width', f.w * s);
    f.svg.setAttribute('height', f.h * s);
    hoja.style.cssText = 'width:' + f.w * s + 'px;height:' + f.h * s + 'px';
    marco.scrollTop = 0;
}

function ptCompletaAmpliar() {
    ptGrande.ampliada = !ptGrande.ampliada;
    ptEl('ptAmpliar').textContent = ptGrande.ampliada ? 'Ver entera' : 'Ampliar';
    ptCompletaDibujar();
}

function ptCompletaCerrar(desdeAtras) {
    if (!ptGrande) return;
    var g = ptGrande;
    ptGrande = null;
    if (g.luz) g.luz.release().catch(function() {});
    if (document.fullscreenElement) document.exitFullscreen().catch(function() {});
    g.caja.remove();
    if (desdeAtras !== true && history.state && history.state.ptCompleta) history.back();
}
window.addEventListener('popstate', function() { ptCompletaCerrar(true); });
document.addEventListener('fullscreenchange', function() { if (ptGrande && ptGrande.entro && !document.fullscreenElement) ptCompletaCerrar(); });
document.addEventListener('keydown', function(e) { if (e.key === 'Escape') ptCompletaCerrar(); });

window.addEventListener('afterprint', function() { if (pt.m) ptPintarHoja(); });

var ptEspera = null;
window.addEventListener('resize', function() {
    clearTimeout(ptEspera);
    ptEspera = setTimeout(function() { ptCompletaDibujar(); if (pt.m && pt.dibujo && !pt.sonido) ptDibujar(); }, 200);
});

window.addEventListener('beforeunload', function(e) { if (pt.editando && pt.cambios) e.preventDefault(); });

// ---------- Quién puede verlas ----------
// El móvil unido a un músico para picar se identifica en Firebase; las reglas comprueban que sigue unido.
function ptAcceso() {
    // Hay que esperar a la sesión: entrar como anónimo antes de tiempo cerraría la del administrador
    return sesionLista.then(function() { return esAdmin ? null : ptRegistrarMovil(); });
}

function ptRegistrarMovil() {
    var yo = picarMovil();
    if (!yo) return Promise.reject({ code: 'permission-denied' });
    return (auth.currentUser ? Promise.resolve() : auth.signInAnonymously()).then(function() {
        var ref = db.collection('accesos').doc(auth.currentUser.uid);
        return ref.get().then(function(doc) {
            if (doc.exists && doc.data().musico === yo.id && doc.data().movil === yo.movil) return;
            return picarCrear(ref, { musico: yo.id, movil: yo.movil });
        });
    });
}

function ptMostrarOpcion() {
    ['opcionPartituras', 'opcionAsistencia'].forEach(function(id) {
        ptEl(id).style.display = puedeVerAsistencia() ? 'flex' : 'none';
    });
    if (typeof afMostrarOpcion === 'function') afMostrarOpcion();
}
ptMostrarOpcion();
