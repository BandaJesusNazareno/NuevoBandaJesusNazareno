// =========================================================
// PICAR: los músicos apuntan su asistencia escaneando el QR de la banda
// =========================================================
// - El código del QR NO está aquí: se guarda en Firebase y solo lo lee el administrador.
// - Vale para cualquier acto de hoy (ensayos, pasacalles, procesiones...), desde 45 min antes hasta 1 h después de empezar.
// - La app del administrador pasa los fichajes a la asistencia y pone "No" al resto.
var PICAR_ANTES = 45 * 60000;
var PICAR_DESPUES = 60 * 60000;
var PICAR_DIAS_ATRAS = 45;

var picarActivo = false;     // lo ven todos
var picarAjustes = null;     // solo el administrador: { codigo, activo, desde }
var picarCamara = null;
var picarSincronizando = false;

function picarEl(id) { return document.getElementById(id); }

function picarFecha(d) { return fechaISO(d); }

function picarHora(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function picarInicio(evento) {
    var f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(evento.fecha || '');
    var h = /^(\d{1,2}):(\d{2})$/.exec(horaComparable(evento.hora));
    if (!f || !h || +h[1] > 23) return null;
    return new Date(+f[1], +f[2] - 1, +f[3], +h[1], +h[2]);
}

function picarActos() {
    return Object.keys(eventosMap).map(function(id) { return eventosMap[id]; }).filter(function(ev) {
        return !!picarInicio(ev);
    }).sort(function(a, b) { return picarInicio(a) - picarInicio(b); });
}

function picarEnHora(evento, ms, margen) {
    var t = picarInicio(evento).getTime();
    return ms >= t - PICAR_ANTES - (margen || 0) && ms <= t + PICAR_DESPUES + (margen || 0);
}

function picarAleatorio(bytes) {
    return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(bytes)), function(b) {
        return b.toString(16).padStart(2, '0');
    }).join('');
}

function picarCargarScript(src) {
    return new Promise(function(ok, mal) {
        if (document.querySelector('script[src="' + src + '"]')) return ok();
        var s = document.createElement('script');
        s.src = src;
        s.onload = ok;
        s.onerror = function() { s.remove(); mal(new Error('sin conexión')); };
        document.head.appendChild(s);
    });
}

// ---------- Pantalla ----------
function picarPintar(html) {
    picarEl('contenidoPicar').innerHTML = html;
}

function picarMensaje(icono, titulo, texto, botones) {
    picarPararCamara();
    picarPintar('<div class="picar-mensaje"><div class="picar-icono">' + icono + '</div><h3>' + esc(titulo) + '</h3><p>' + esc(texto) + '</p>' + (botones || '') + '</div>');
}

function picarBoton(texto, accion, clase) {
    return '<button type="button" class="' + (clase || 'btn-accion-principal') + ' picar-boton" onclick="' + accion + '">' + texto + '</button>';
}

function abrirPicar() {
    picarEl('modalPicar').style.display = 'block';
    document.body.style.overflow = 'hidden';
    picarEl('tituloPicar').textContent = esAdmin ? 'Picar con QR' : 'Picar asistencia';
    if (esAdmin) picarPintarAdmin();
    else picarEmpezar();
}

function cerrarPicar() {
    picarPararCamara();
    picarEl('modalPicar').style.display = 'none';
    document.body.style.overflow = 'auto';
}

// ---------- Músicos ----------
function picarMovil() {
    try { return JSON.parse(localStorage.getItem('bandaPicar')) || null; } catch (err) { return null; }
}

function picarActoAbierto() {
    var ahora = Date.now();
    return picarActos().filter(function(ev) { return ev.fecha === fechaHoyLocal() && picarEnHora(ev, ahora); })[0] || null;
}

// Devuelve true si se puede abrir la cámara: a cualquier hora, si está activado y no se ha picado ya hoy
function picarPuedeEscanear() {
    if (!picarActivo) {
        picarMensaje('📲', 'Todavía no está activado', 'El administrador de la banda aún no ha activado el QR.');
        return false;
    }
    var yo = picarMovil();
    if (yo && yo.ultimo === fechaHoyLocal()) {
        picarMensaje('✅', 'Hola, ' + yo.nombre, 'Ya has picado hoy a las ' + yo.hora + '.');
        return false;
    }
    return true;
}

// Devuelve true si se puede picar ahora; si no, explica por qué. Se mira después de leer el QR.
function picarComprobar() {
    if (!picarPuedeEscanear()) return false;
    if (picarActoAbierto()) return true;

    var ahora = Date.now();
    var prox = picarActos().filter(function(ev) { return picarInicio(ev).getTime() - PICAR_ANTES > ahora; })[0];
    picarMensaje('🕘', 'Ahora no se puede picar', 'El QR se ha leído bien, pero no se ha apuntado nada. ' + (prox ?
        'Lo próximo es «' + (prox.titulo || prox.tipo) + '», el ' + obtenerNombreDia(prox.fecha) + ' ' + formatearFecha(prox.fecha) + '. Podrás picar de ' +
        picarHora(new Date(picarInicio(prox).getTime() - PICAR_ANTES)) + ' a ' + picarHora(new Date(picarInicio(prox).getTime() + PICAR_DESPUES)) + '.' :
        'No hay ningún acto próximo en la agenda.'));
    return false;
}

// Horario del acto de ahora o del siguiente, para enseñarlo debajo de la cámara
function picarHorarioHTML() {
    var ahora = Date.now();
    var acto = picarActos().filter(function(ev) { return picarInicio(ev).getTime() + PICAR_DESPUES >= ahora; })[0];
    if (!acto) return '<div class="picar-horario">No hay ningún acto próximo en la agenda.</div>';
    var ini = picarInicio(acto).getTime(), abierto = picarEnHora(acto, ahora);
    var dia = acto.fecha === fechaHoyLocal() ? 'Hoy' : obtenerNombreDia(acto.fecha) + ' ' + formatearFecha(acto.fecha);
    return '<div class="picar-horario' + (abierto ? ' abierto' : '') + '"><small>🕘 Horario para picar</small>' +
        '<strong>' + picarHora(new Date(ini - PICAR_ANTES)) + ' a ' + picarHora(new Date(ini + PICAR_DESPUES)) + '</strong>' +
        '<span><span class="picar-dia">' + dia + '</span> · ' + esc(acto.titulo || acto.tipo) + '</span>' +
        '<em>' + (abierto ? 'Ya puedes picar' : 'Todavía no se puede picar') + '</em></div>';
}

function picarEmpezar() {
    if (!picarPuedeEscanear()) return;
    var yo = picarMovil();
    picarPintar('<p class="picar-ayuda">' + (yo ? 'Hola, <strong>' + esc(yo.nombre) + '</strong>. ' : '') + 'Apunta con la cámara al QR de la banda.</p>' +
        '<div class="picar-visor"><video id="videoPicar" playsinline muted autoplay poster="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="></video><span class="picar-marco"></span></div>' +
        '<p id="avisoCamara" class="picar-ayuda"></p><div id="horarioPicar">' + picarHorarioHTML() + '</div>');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return picarSinCamara();
    var turno = picarCamara = { activa: true };
    // El APK antiguo se queda en blanco sin dar error: primero una pista y, si no llega imagen, se explica qué hacer
    // Si llega la hora con la cámara abierta, el horario se actualiza
    turno.reloj = setInterval(function() { if (picarEl('horarioPicar')) picarEl('horarioPicar').innerHTML = picarHorarioHTML(); }, 15000);
    turno.pista = setTimeout(function() {
        if (turno.activa && !turno.imagen) picarEl('avisoCamara').textContent = 'Si el móvil te pregunta, pulsa «Permitir» para usar la cámara.';
    }, 3000);
    turno.vigia = setTimeout(function() {
        if (turno.activa && !turno.imagen && (PICAR_APK || turno.flujo)) picarSinCamara();
    }, 15000);
    Promise.all([
        picarCargarScript('jsQR.js'),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function(flujo) {
            turno.flujo = flujo;
            if (!turno.activa) flujo.getTracks().forEach(function(t) { t.stop(); });
        })
    ]).then(function() {
        if (!turno.activa) return;
        var video = picarEl('videoPicar');
        video.srcObject = turno.flujo;
        Promise.resolve(video.play()).catch(function(err) { console.log('El vídeo no arranca:', err); });
        setTimeout(function() { if (turno.activa && !turno.imagen) picarSinCamara(); }, 6000);
        picarLeer(video, turno);
    }).catch(function(err) {
        console.log('Cámara no disponible:', err);
        if (turno.activa) picarSinCamara();
    });
}

var PICAR_APK = /; wv\)/.test(navigator.userAgent); // la página abierta dentro de otra app

function picarSinCamara() {
    picarMensaje('📷', PICAR_APK ? 'Pica con la cámara del móvil' : 'No se puede abrir la cámara',
        PICAR_APK ? 'Si te ha pedido permiso para la cámara, dáselo y prueba otra vez. Si no te lo pide, esta es la app antigua: abre la cámara normal de tu móvil, apunta al QR y pulsa el enlace que sale.' :
            'Da permiso a la cámara y prueba otra vez. Si no te lo pide, cierra esta app, abre la cámara normal de tu móvil, apunta al QR y pulsa el enlace que sale.',
        picarBoton('Probar otra vez', 'picarEmpezar()'));
}

function picarPararCamara() {
    if (!picarCamara) return;
    picarCamara.activa = false;
    clearTimeout(picarCamara.espera);
    clearTimeout(picarCamara.vigia);
    clearTimeout(picarCamara.pista);
    clearInterval(picarCamara.reloj);
    if (picarCamara.flujo) picarCamara.flujo.getTracks().forEach(function(t) { t.stop(); });
    picarCamara = null;
}

function picarCodigoDe(texto) {
    try {
        var url = new URL(texto);
        var codigo = url.searchParams.get('picar');
        return url.origin === location.origin && /^[0-9a-f]{32}$/.test(codigo || '') ? codigo : null;
    } catch (err) { return null; }
}

function picarLeer(video, turno) {
    var lienzo = document.createElement('canvas');
    var ctx = lienzo.getContext('2d', { willReadFrequently: true });
    (function paso() {
        if (!turno.activa) return;
        if (video.videoWidth) {
            if (!turno.imagen) picarEl('avisoCamara').textContent = '';
            turno.imagen = true;
            var escala = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            lienzo.width = Math.round(video.videoWidth * escala);
            lienzo.height = Math.round(video.videoHeight * escala);
            ctx.drawImage(video, 0, 0, lienzo.width, lienzo.height);
            var img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
            var qr = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (qr && qr.data) {
                var codigo = picarCodigoDe(qr.data);
                if (codigo) {
                    picarPararCamara();
                    if (navigator.vibrate) navigator.vibrate(80);
                    picarConCodigo(codigo);
                    return;
                }
                picarEl('avisoCamara').textContent = 'Ese QR no es el de la banda.';
            }
        }
        turno.espera = setTimeout(paso, 150);
    })();
}

var picarCodigoLeido = null;

function picarConCodigo(codigo) {
    if (!picarComprobar()) return;
    picarCodigoLeido = codigo;
    if (picarMovil()) picarFichar();
    else picarElegirNombre();
}

function picarElegirNombre() {
    picarMensaje('⏳', 'Un momento', 'Cargando los músicos…');
    db.collection('componentes').get().then(function(snap) {
        var musicos = [];
        snap.forEach(function(doc) { musicos.push({ id: doc.id, nombre: String(doc.data().nombre || '') }); });
        musicos.sort(function(a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });

        picarPintar('<p class="picar-ayuda"><strong>¿Quién eres?</strong><br>Solo se elige la primera vez. Este móvil lo recordará.</p>' +
            '<input type="text" id="buscarPicar" class="picar-buscar" placeholder="🔍 Busca tu nombre..."><div id="nombresPicar"></div>');
        var lista = picarEl('nombresPicar');
        musicos.forEach(function(m) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'picar-nombre';
            b.textContent = m.nombre;
            b.onclick = function() {
                if (confirm('¿Eres ' + m.nombre + '?\n\nEste móvil quedará unido a ese nombre.')) picarVincular(m);
            };
            lista.appendChild(b);
        });
        picarEl('buscarPicar').oninput = function() {
            var t = normalizarClaseTipo(this.value);
            Array.prototype.forEach.call(lista.children, function(b) {
                b.style.display = normalizarClaseTipo(b.textContent).indexOf(t) !== -1 || !this.value.trim() ? '' : 'none';
            }, this);
        };
    }).catch(picarError);
}

// Las transacciones fallan si no hay conexión, así nunca se dice "apuntado" sin estarlo
function picarCrear(ref, datos) {
    return db.runTransaction(function(t) {
        t.set(ref, datos);
        return Promise.resolve();
    });
}

function picarVincular(musico) {
    picarMensaje('⏳', 'Un momento', 'Guardando…');
    var movil = picarAleatorio(16);
    picarCrear(db.collection('vinculos').doc(musico.id), {
        movil: movil,
        codigo: picarCodigoLeido,
        creadoEn: firebase.firestore.FieldValue.serverTimestamp()
    }).then(function() {
        localStorage.setItem('bandaPicar', JSON.stringify({ id: musico.id, nombre: musico.nombre, movil: movil }));
        ptMostrarOpcion();
        picarFichar();
    }).catch(function(err) {
        if (err.code !== 'permission-denied') return picarError(err);
        picarMensaje('🔒', 'No se ha podido unir', musico.nombre + ' ya está unido a otro móvil, o el QR ya no es válido. Díselo al administrador.',
            picarBoton('Elegir otro nombre', 'picarElegirNombre()'));
    });
}

function picarFichar() {
    var yo = picarMovil();
    var acto = picarActoAbierto();
    if (!yo || !acto) return picarComprobar();
    picarMensaje('⏳', 'Un momento', 'Apuntando tu asistencia…');

    picarCrear(db.collection('fichajes').doc(acto.fecha + '_' + yo.id), {
        fecha: acto.fecha,
        musico: yo.id,
        evento: acto.id,
        movil: yo.movil,
        codigo: picarCodigoLeido,
        hora: firebase.firestore.FieldValue.serverTimestamp()
    }).then(function() {
        yo.ultimo = acto.fecha;
        yo.hora = picarHora(new Date());
        localStorage.setItem('bandaPicar', JSON.stringify(yo));
        picarMensaje('✅', 'Hola, ' + yo.nombre, 'Asistencia apuntada a las ' + yo.hora + '. ¡A disfrutar!');
    }).catch(function(err) {
        if (err.code !== 'permission-denied') return picarError(err);
        picarMensaje('⚠️', 'No se ha podido picar', 'Puede que ya hayas picado hoy, que el QR sea antiguo o que el administrador haya desvinculado este móvil. Si no lo sabes, díselo a él.',
            picarBoton('Escanear otra vez', 'picarEmpezar()') + picarBoton('Volver a elegir mi nombre', 'picarOlvidar()', 'btn-secundario'));
    });
}

function picarOlvidar() {
    localStorage.removeItem('bandaPicar');
    ptMostrarOpcion();
    picarEmpezar();
}

function picarError(err) {
    console.error('Error al picar:', err);
    picarMensaje('📡', 'No se ha podido apuntar', 'Comprueba tu conexión a internet y prueba otra vez.', picarBoton('Probar otra vez', 'picarEmpezar()'));
}

// ---------- Administrador ----------
function picarPintarAdmin() {
    picarMensaje('⏳', 'Un momento', 'Cargando…');
    Promise.all([picarLeerAjustes(), db.collection('vinculos').get(), db.collection('componentes').get()]).then(function(r) {
        if (!esAdmin) return;
        var unidos = {}, musicos = [];
        r[1].forEach(function(d) { unidos[d.id] = true; });
        r[2].forEach(function(d) { musicos.push({ id: d.id, nombre: String(d.data().nombre || '') }); });
        musicos.sort(function(a, b) { return a.nombre.localeCompare(b.nombre, 'es'); });
        var conMovil = musicos.filter(function(m) { return unidos[m.id]; });
        var activo = !!(picarAjustes && picarAjustes.activo);

        picarPintar(
            '<div class="picar-caja"><h3>1. El QR</h3><p>De bolsillo, tamaño tarjeta, para llevarlo a todos los actos. Imprímelo en A4 al 100 % y recórtalo: salen 4 iguales.</p>' + picarBoton('⬇️ QR de bolsillo', 'picarDescargar(true)') +
                picarBoton('Cartel grande para el local', 'picarDescargar(false)', 'btn-secundario') + '</div>' +
            '<div class="picar-caja"><h3>2. ' + (activo ? 'Está activado ✅' : 'Está apagado') + '</h3><p>' + (activo ?
                'Los músicos ven el botón Picar. Una hora después de empezar cada acto, quien no haya picado se queda con «No».' :
                'Actívalo cuando tengas el QR impreso. Mientras esté apagado no se pone ningún «No» automático.') + '</p>' +
                picarBoton(activo ? 'Apagar' : 'Activar', 'picarCambiarActivo(' + !activo + ')', activo ? 'btn-secundario' : '') + '</div>' +
            '<div class="picar-caja"><h3>3. Móviles unidos (' + conMovil.length + ' de ' + musicos.length + ')</h3><p>Si alguien cambia de móvil o se equivoca de nombre, desvincúlalo.</p><div id="listaVinculos"></div></div>' +
            (activo ? '<div class="picar-caja"><h3>¿Tú también tocas?</h3>' + picarBoton('📲 Picar yo', 'picarEmpezar()') + '</div>' : '') +
            '<div class="picar-caja"><h3>¿Se ha compartido el QR?</h3><p>Crea uno nuevo. El anterior dejará de funcionar y tendrás que imprimirlo otra vez.</p>' + picarBoton('Crear QR nuevo', 'picarNuevoCodigo()', 'btn-secundario') + '</div>'
        );
        var lista = picarEl('listaVinculos');
        conMovil.forEach(function(m) {
            var fila = document.createElement('div');
            fila.className = 'picar-fila';
            fila.innerHTML = '<span>' + esc(m.nombre) + '</span><button type="button" class="btn-secundario">Desvincular</button>';
            fila.lastChild.onclick = function() {
                if (!confirm('¿Desvincular el móvil de ' + m.nombre + '? La próxima vez tendrá que elegir su nombre otra vez.')) return;
                db.collection('vinculos').doc(m.id).delete().then(picarPintarAdmin).catch(picarErrorAdmin);
            };
            lista.appendChild(fila);
        });
    }).catch(picarErrorAdmin);
}

function picarErrorAdmin(err) {
    console.error('Error en Picar:', err);
    picarMensaje('⚠️', 'No se ha podido cargar', 'Comprueba tu conexión y prueba otra vez.', picarBoton('Probar otra vez', 'picarPintarAdmin()'));
}

function picarLeerAjustes() {
    return db.collection('ajustes').doc('picar').get().then(function(doc) {
        picarAjustes = doc.exists ? doc.data() : null;
        return picarAjustes;
    });
}

function picarGuardarAjustes(cambios) {
    return db.collection('ajustes').doc('picar').set(cambios, { merge: true }).then(picarLeerAjustes);
}

function picarAsegurarCodigo() {
    return picarLeerAjustes().then(function(a) {
        return a && a.codigo ? a : picarGuardarAjustes({ codigo: picarAleatorio(16), activo: false });
    });
}

// Los "No" automáticos empiezan en el primer acto que todavía no haya comenzado
function picarDesde() {
    var hoy = fechaHoyLocal();
    var empezado = picarActos().some(function(ev) { return ev.fecha === hoy && picarInicio(ev) <= new Date(); });
    var manana = new Date();
    manana.setDate(manana.getDate() + 1);
    return empezado ? picarFecha(manana) : hoy;
}

function picarPausar() {
    picarSincronizando = true;
    return function() { picarSincronizando = false; };
}

// Al reiniciar las asistencias se borran también los fichajes; si no, volverían a aparecer
function picarOperacionesReinicio() {
    return Promise.all([db.collection('fichajes').get(), picarLeerAjustes()]).then(function(res) {
        var ops = [];
        if (res[1] && res[1].activo) ops.push(function(lote) { lote.set(db.collection('ajustes').doc('picar'), { desde: picarDesde() }, { merge: true }); });
        res[0].forEach(function(doc) {
            if (doc.id !== 'copia-asistencias') ops.push(function(lote) { lote.delete(db.collection('fichajes').doc(doc.id)); });
        });
        return ops;
    });
}

function picarCambiarActivo(activar) {
    picarAsegurarCodigo().then(function() {
        return picarGuardarAjustes(activar ? { activo: true, desde: picarDesde() } : { activo: false });
    }).then(function() {
        return db.collection('ajustes').doc('publico').set({ picarActivo: activar }, { merge: true });
    }).then(picarPintarAdmin).catch(picarErrorAdmin);
}

function picarNuevoCodigo() {
    if (!confirm('¿Crear un QR nuevo? El que tengas impreso dejará de funcionar.')) return;
    picarGuardarAjustes({ codigo: picarAleatorio(16) }).then(function() {
        alert('QR nuevo creado. Descárgalo e imprímelo otra vez.');
        picarPintarAdmin();
    }).catch(picarErrorAdmin);
}

function picarDibujar(codigo, bolsillo) {
    var escudo = new Image();
    escudo.src = 'escudo.png';
    return Promise.all([
        picarCargarScript('qrcode.js'), escudo.decode(),
        document.fonts.load('700 90px "Source Serif 4"'), document.fonts.load('400 40px "Source Serif 4"')
    ]).then(function() {
        var qr = qrcode(0, 'M');
        qr.addData(location.origin + location.pathname + '?picar=' + codigo);
        qr.make();
        if (bolsillo) return picarDibujarBolsillo(qr, escudo);
        var c = document.createElement('canvas');
        c.width = 1240; c.height = 1754; // A4
        var x = c.getContext('2d');
        x.fillStyle = '#fff'; x.fillRect(0, 0, 1240, 1754);
        x.strokeStyle = '#6b0c19'; x.lineWidth = 14; x.strokeRect(40, 40, 1160, 1674);
        x.strokeStyle = '#c9912f'; x.lineWidth = 4; x.strokeRect(60, 60, 1120, 1634);
        x.drawImage(escudo, 500, 90, 240, 240 * escudo.height / escudo.width);
        x.textAlign = 'center';
        function t(texto, y, tam, color, peso) {
            x.fillStyle = color; x.font = (peso || 700) + ' ' + tam + 'px "Source Serif 4", Georgia, serif';
            x.fillText(texto, 620, y);
        }
        t('BANDA JESÚS NAZARENO', 435, 60, '#6b0c19');
        t('Pica aquí tu asistencia', 535, 84, '#1a1a1a');
        var n = qr.getModuleCount(), lado = Math.floor(780 / n), total = lado * n, x0 = Math.round((1240 - total) / 2), y0 = 600;
        x.fillStyle = '#000';
        for (var f = 0; f < n; f++) for (var k = 0; k < n; k++) if (qr.isDark(f, k)) x.fillRect(x0 + k * lado, y0 + f * lado, lado, lado);
        t('1. Abre la app de la banda y pulsa «Picar»', y0 + total + 90, 42, '#1a1a1a', 400);
        t('2. Apunta con la cámara a este QR', y0 + total + 150, 42, '#1a1a1a', 400);
        t('Desde 45 minutos antes hasta 1 hora después de empezar', y0 + total + 225, 34, '#6b0c19', 600);
        return c;
    });
}

// Hoja A4 a 300 puntos por pulgada con 4 tarjetas de 85,6 x 54 mm (como una tarjeta de crédito)
function picarDibujarBolsillo(qr, escudo) {
    var mm = 300 / 25.4;
    var c = document.createElement('canvas');
    c.width = 2480; c.height = 3508;
    var x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    var an = Math.round(85.6 * mm), al = Math.round(54 * mm), n = qr.getModuleCount();
    var modulo = Math.floor(45 * mm / n), lado = modulo * n;

    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function(p) {
        var x0 = Math.round(15 * mm) + p[0] * (an + Math.round(8 * mm)), y0 = Math.round(20 * mm) + p[1] * (al + Math.round(8 * mm));
        x.strokeStyle = '#999'; x.lineWidth = 2; x.setLineDash([14, 10]);
        x.strokeRect(x0, y0, an, al); // línea de corte
        x.setLineDash([]);

        // QR a la izquierda, con su margen blanco
        var qx = x0 + Math.round(4.5 * mm), qy = y0 + Math.round((al - lado) / 2);
        x.fillStyle = '#000';
        for (var f = 0; f < n; f++) for (var k = 0; k < n; k++) if (qr.isDark(f, k)) x.fillRect(qx + k * modulo, qy + f * modulo, modulo, modulo);

        // Escudo y texto a la derecha
        var tx = qx + lado + Math.round(4.5 * mm), ta = x0 + an - tx, cx = tx + ta / 2;
        x.fillStyle = '#6b0c19';
        x.fillRect(tx, y0 + 1, ta - 1, al - 2);
        var ea = Math.round(19 * mm), eh = ea * escudo.height / escudo.width;
        x.drawImage(escudo, cx - ea / 2, y0 + Math.round(3.5 * mm), ea, eh);
        x.textAlign = 'center';
        function t(texto, y, tam, color, peso) {
            x.fillStyle = color;
            x.font = peso + ' ' + Math.round(tam * mm) + 'px "Source Serif 4", Georgia, serif';
            x.fillText(texto, cx, y0 + Math.round(y * mm), ta - 2 * mm);
        }
        t('BANDA JESÚS', 30, 3.5, '#ffd876', 700);
        t('NAZARENO', 34, 3.5, '#ffd876', 700);
        t('Pica aquí', 41, 4.4, '#fff', 700);
        t('tu asistencia', 45.5, 4, '#fff', 700);
    });
    x.textAlign = 'left';
    x.fillStyle = '#555';
    x.font = '400 40px "Source Serif 4", Georgia, serif';
    x.fillText('Imprime esta hoja en A4 al 100 % (tamaño real) y recorta por la línea de puntos.', Math.round(15 * mm), Math.round(14 * mm));
    return c;
}

function picarDescargar(bolsillo) {
    picarAsegurarCodigo().then(function(a) { return picarDibujar(a.codigo, bolsillo); }).then(function(c) {
        c.toBlob(function(blob) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = bolsillo ? 'QR de bolsillo.png' : 'Cartel QR asistencia.png';
            a.click();
            setTimeout(function() { URL.revokeObjectURL(a.href); }, 60000);
        }, 'image/png');
    }).catch(picarErrorAdmin);
}

// Pasa los fichajes a la asistencia. Lo que el administrador marque a mano nunca se cambia.
function picarSincronizar() {
    if (!esAdmin || picarSincronizando || !Object.keys(eventosMap).length) return Promise.resolve();
    picarSincronizando = true;
    var cambios = false;
    return picarLeerAjustes().then(function(aj) {
        if (!aj || !aj.activo || !aj.desde) return;
        var hoy = fechaHoyLocal(), ahora = Date.now(), minimo = new Date();
        minimo.setDate(minimo.getDate() - PICAR_DIAS_ATRAS);
        var desde = aj.desde > picarFecha(minimo) ? aj.desde : picarFecha(minimo);
        var porDia = {};
        picarActos().forEach(function(ev) {
            if (ev.fecha >= desde && ev.fecha <= hoy && picarInicio(ev).getTime() - PICAR_ANTES <= ahora) (porDia[ev.fecha] = porDia[ev.fecha] || []).push(ev);
        });
        var dias = Object.keys(porDia);
        if (!dias.length) return;
        return db.collection('componentes').get().then(function(snap) {
            var musicos = {};
            snap.forEach(function(d) { musicos[d.id] = d.data().fechaAlta || '2024-01-01'; });
            return Promise.all(dias.map(function(dia) {
                return picarSincronizarDia(dia, porDia[dia], musicos).then(function(c) { cambios = cambios || c; });
            }));
        });
    }).catch(function(err) {
        console.error('No se han podido pasar los fichajes:', err);
    }).then(function() {
        picarSincronizando = false;
        if (cambios && picarEl('modalAsistencia').style.display === 'block') cargarComponentesYAsistencia();
    });
}

function picarSincronizarDia(dia, actos, musicos) {
    var ref = db.collection('asistencias').doc(dia);
    return ref.get().then(function(doc) {
        var datos = doc.exists ? doc.data() : {};
        if (datos.cerrado) return false;
        return db.collection('fichajes').where('fecha', '==', dia).get().then(function(snap) {
            var registros = datos.registros || {}, nuevos = {}, picados = 0;
            snap.forEach(function(d) {
                var f = d.data();
                if (!musicos[f.musico] || !f.hora) return;
                // La hora la pone Firebase, no el móvil: no vale cambiar el reloj
                var ms = f.hora.toMillis();
                if (!actos.some(function(ev) { return picarEnHora(ev, ms, 5 * 60000); })) return;
                picados++;
                if (!registros[f.musico]) nuevos[f.musico] = 'asiste';
            });

            var terminado = actos.every(function(ev) { return Date.now() > picarInicio(ev).getTime() + PICAR_DESPUES + 5 * 60000; });
            var haIdoAlguien = picados > 0 || Object.keys(registros).some(function(id) { return registros[id] === 'asiste'; });
            // Si no ha ido nadie, se entiende que ese acto no se hizo
            var cerrar = terminado && haIdoAlguien;
            if (cerrar) {
                Object.keys(musicos).forEach(function(id) {
                    var alta = musicos[id];
                    if (alta.indexOf('/') !== -1) alta = alta.split('/').reverse().join('-');
                    if (alta <= dia && !registros[id] && !nuevos[id]) nuevos[id] = 'no';
                });
            }
            if (!Object.keys(nuevos).length && !cerrar) return false;
            var cambio = { fecha: dia, registros: nuevos };
            if (cerrar) cambio.cerrado = true;
            return ref.set(cambio, { merge: true }).then(function() { return true; });
        });
    });
}

// ---------- Arranque ----------
function picarMostrarBoton() {
    picarEl('btnPicar').style.display = picarActivo || esAdmin ? '' : 'none';
}

function picarAlCambiarSesion() {
    if (!esAdmin) picarAjustes = null;
    if (picarEl('modalPicar').style.display === 'block') cerrarPicar();
    picarMostrarBoton();
    if (window.ptMostrarOpcion) ptMostrarOpcion();
    if (esAdmin && agendaCargada) recuperarPantalla();
    picarSincronizar();
}

var picarCodigoEnlace = picarCodigoDe(location.href);
if (picarCodigoEnlace) history.replaceState(null, '', location.pathname);

var picarListo = { agenda: false, ajustes: false };

function picarAlCargarAgenda() {
    picarListo.agenda = true;
    if (!picarCodigoEnlace) recuperarPantalla();
    picarAbrirEnlace();
    picarSincronizar();
}

// Si se ha abierto la app escaneando el QR con la cámara del móvil
function picarAbrirEnlace() {
    if (!picarCodigoEnlace || !picarListo.agenda || !picarListo.ajustes) return;
    var codigo = picarCodigoEnlace;
    picarCodigoEnlace = null;
    picarEl('modalPicar').style.display = 'block';
    document.body.style.overflow = 'hidden';
    picarConCodigo(codigo);
}

db.collection('ajustes').doc('publico').onSnapshot(function(doc) {
    picarActivo = !!(doc.exists && doc.data().picarActivo);
    picarListo.ajustes = true;
    picarMostrarBoton();
    picarAbrirEnlace();
}, function(err) { console.log('Picar no disponible:', err.code); });

setInterval(function() {
    var hoy = fechaHoyLocal();
    if (esAdmin && !document.hidden && picarActos().some(function(ev) { return ev.fecha === hoy; })) picarSincronizar();
}, 60000);
document.addEventListener('visibilitychange', function() {
    if (document.hidden) { if (picarCamara) cerrarPicar(); }
    else picarSincronizar();
});

// La agenda o la sesión pueden haber llegado antes que este archivo
if (esAdmin) picarAlCambiarSesion();
if (agendaCargada) picarAlCargarAgenda();
