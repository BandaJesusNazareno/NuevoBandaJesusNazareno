// =========================================================
// PICAR: los músicos apuntan su asistencia escaneando el QR del local
// =========================================================
// - El código del QR NO está aquí: se guarda en Firebase y solo lo lee el administrador.
// - Solo se pica en los ensayos de hoy, desde 45 min antes hasta 1 h después de empezar.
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

function picarEnsayos() {
    return Object.keys(eventosMap).map(function(id) { return eventosMap[id]; }).filter(function(ev) {
        return normalizarClaseTipo(ev.tipo) === 'ensayo' && picarInicio(ev);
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

function picarEnsayoAbierto() {
    var ahora = Date.now();
    return picarEnsayos().filter(function(ev) { return ev.fecha === fechaHoyLocal() && picarEnHora(ev, ahora); })[0] || null;
}

// Devuelve true si se puede picar ahora; si no, explica por qué
function picarComprobar() {
    if (!picarActivo) {
        picarMensaje('📲', 'Todavía no está activado', 'El administrador de la banda aún no ha activado el QR.');
        return false;
    }
    var yo = picarMovil();
    if (yo && yo.ultimo === fechaHoyLocal()) {
        picarMensaje('✅', 'Hola, ' + yo.nombre, 'Ya has picado hoy a las ' + yo.hora + '.');
        return false;
    }
    if (picarEnsayoAbierto()) return true;

    var ahora = Date.now();
    var prox = picarEnsayos().filter(function(ev) { return picarInicio(ev).getTime() - PICAR_ANTES > ahora; })[0];
    picarMensaje('🕘', 'Ahora no se puede picar', prox ?
        'El próximo ensayo es el ' + obtenerNombreDia(prox.fecha) + ' ' + formatearFecha(prox.fecha) + '. Podrás picar de ' +
        picarHora(new Date(picarInicio(prox).getTime() - PICAR_ANTES)) + ' a ' + picarHora(new Date(picarInicio(prox).getTime() + PICAR_DESPUES)) + '.' :
        'No hay ningún ensayo próximo en la agenda.');
    return false;
}

function picarEmpezar() {
    if (!picarComprobar()) return;
    var yo = picarMovil();
    picarPintar('<p class="picar-ayuda">' + (yo ? 'Hola, <strong>' + esc(yo.nombre) + '</strong>. ' : '') + 'Apunta con la cámara al QR del local.</p>' +
        '<div class="picar-visor"><video id="videoPicar" playsinline muted></video><span class="picar-marco"></span></div>' +
        '<p id="avisoCamara" class="picar-ayuda"></p>');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return picarSinCamara();
    var turno = picarCamara = { activa: true };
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
        video.play();
        picarLeer(video, turno);
    }).catch(function(err) {
        console.log('Cámara no disponible:', err);
        if (turno.activa) picarSinCamara();
    });
}

function picarSinCamara() {
    picarMensaje('📷', 'No se puede abrir la cámara',
        'Da permiso a la cámara y prueba otra vez. Si no te lo pide, cierra esta app, abre la cámara normal de tu móvil, apunta al QR y pulsa el enlace que sale.',
        picarBoton('Probar otra vez', 'picarEmpezar()'));
}

function picarPararCamara() {
    if (!picarCamara) return;
    picarCamara.activa = false;
    clearTimeout(picarCamara.espera);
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
        picarFichar();
    }).catch(function(err) {
        if (err.code !== 'permission-denied') return picarError(err);
        picarMensaje('🔒', 'No se ha podido unir', musico.nombre + ' ya está unido a otro móvil, o el QR ya no es válido. Díselo al administrador.',
            picarBoton('Elegir otro nombre', 'picarElegirNombre()'));
    });
}

function picarFichar() {
    var yo = picarMovil();
    var ensayo = picarEnsayoAbierto();
    if (!yo || !ensayo) return picarComprobar();
    picarMensaje('⏳', 'Un momento', 'Apuntando tu asistencia…');

    picarCrear(db.collection('fichajes').doc(ensayo.fecha + '_' + yo.id), {
        fecha: ensayo.fecha,
        musico: yo.id,
        evento: ensayo.id,
        movil: yo.movil,
        codigo: picarCodigoLeido,
        hora: firebase.firestore.FieldValue.serverTimestamp()
    }).then(function() {
        yo.ultimo = ensayo.fecha;
        yo.hora = picarHora(new Date());
        localStorage.setItem('bandaPicar', JSON.stringify(yo));
        picarMensaje('✅', 'Hola, ' + yo.nombre, 'Asistencia apuntada a las ' + yo.hora + '. ¡Buen ensayo!');
    }).catch(function(err) {
        if (err.code !== 'permission-denied') return picarError(err);
        picarMensaje('⚠️', 'No se ha podido picar', 'Puede que ya hayas picado hoy, que el QR sea antiguo o que el administrador haya desvinculado este móvil. Si no lo sabes, díselo a él.',
            picarBoton('Escanear otra vez', 'picarEmpezar()') + picarBoton('Volver a elegir mi nombre', 'picarOlvidar()', 'btn-secundario'));
    });
}

function picarOlvidar() {
    localStorage.removeItem('bandaPicar');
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
            '<div class="picar-caja"><h3>1. Cartel con el QR</h3><p>Descárgalo, imprímelo y cuélgalo en el local.</p>' + picarBoton('⬇️ Descargar cartel', 'picarDescargarCartel()') + '</div>' +
            '<div class="picar-caja"><h3>2. ' + (activo ? 'Está activado ✅' : 'Está apagado') + '</h3><p>' + (activo ?
                'Los músicos ven el botón Picar. Una hora después de empezar cada ensayo, quien no haya picado se queda con «No».' :
                'Actívalo cuando el cartel esté colgado. Mientras esté apagado no se pone ningún «No» automático.') + '</p>' +
                picarBoton(activo ? 'Apagar' : 'Activar', 'picarCambiarActivo(' + !activo + ')', activo ? 'btn-secundario' : '') + '</div>' +
            '<div class="picar-caja"><h3>3. Móviles unidos (' + conMovil.length + ' de ' + musicos.length + ')</h3><p>Si alguien cambia de móvil o se equivoca de nombre, desvincúlalo.</p><div id="listaVinculos"></div></div>' +
            (activo ? '<div class="picar-caja"><h3>¿Tú también tocas?</h3>' + picarBoton('📲 Picar yo', 'picarEmpezar()') + '</div>' : '') +
            '<div class="picar-caja"><h3>¿Se ha compartido el QR?</h3><p>Crea uno nuevo. El cartel anterior dejará de funcionar y tendrás que imprimir otro.</p>' + picarBoton('Crear QR nuevo', 'picarNuevoCodigo()', 'btn-secundario') + '</div>'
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

function picarCambiarActivo(activar) {
    var hoy = fechaHoyLocal();
    // Los "No" automáticos empiezan en el primer ensayo que todavía no haya comenzado
    var empezado = picarEnsayos().some(function(ev) { return ev.fecha === hoy && picarInicio(ev) <= new Date(); });
    var manana = new Date();
    manana.setDate(manana.getDate() + 1);
    picarAsegurarCodigo().then(function() {
        return picarGuardarAjustes(activar ? { activo: true, desde: empezado ? picarFecha(manana) : hoy } : { activo: false });
    }).then(function() {
        return db.collection('ajustes').doc('publico').set({ picarActivo: activar }, { merge: true });
    }).then(picarPintarAdmin).catch(picarErrorAdmin);
}

function picarNuevoCodigo() {
    if (!confirm('¿Crear un QR nuevo? El cartel que tengas colgado dejará de funcionar.')) return;
    picarGuardarAjustes({ codigo: picarAleatorio(16) }).then(function() {
        alert('QR nuevo creado. Descarga e imprime el cartel otra vez.');
        picarPintarAdmin();
    }).catch(picarErrorAdmin);
}

function picarDibujarCartel(codigo) {
    var escudo = new Image();
    escudo.src = 'escudo.png';
    return Promise.all([
        picarCargarScript('qrcode.js'), escudo.decode(),
        document.fonts.load('700 90px "Source Serif 4"'), document.fonts.load('400 40px "Source Serif 4"')
    ]).then(function() {
        var qr = qrcode(0, 'M');
        qr.addData(location.origin + location.pathname + '?picar=' + codigo);
        qr.make();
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

function picarDescargarCartel() {
    picarAsegurarCodigo().then(function(a) { return picarDibujarCartel(a.codigo); }).then(function(c) {
        c.toBlob(function(blob) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Cartel QR asistencia.png';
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
        picarEnsayos().forEach(function(ev) {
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

function picarSincronizarDia(dia, ensayos, musicos) {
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
                if (!ensayos.some(function(ev) { return picarEnHora(ev, ms, 5 * 60000); })) return;
                picados++;
                if (!registros[f.musico]) nuevos[f.musico] = 'asiste';
            });

            var terminado = ensayos.every(function(ev) { return Date.now() > picarInicio(ev).getTime() + PICAR_DESPUES + 5 * 60000; });
            var haIdoAlguien = picados > 0 || Object.keys(registros).some(function(id) { return registros[id] === 'asiste'; });
            // Si no ha ido nadie, se entiende que ese ensayo no se hizo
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
    picarSincronizar();
}

var picarCodigoEnlace = picarCodigoDe(location.href);
if (picarCodigoEnlace) history.replaceState(null, '', location.pathname);

var picarListo = { agenda: false, ajustes: false };

function picarAlCargarAgenda() {
    picarListo.agenda = true;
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
    if (esAdmin && !document.hidden && picarEnsayos().some(function(ev) { return ev.fecha === hoy; })) picarSincronizar();
}, 60000);
document.addEventListener('visibilitychange', function() {
    if (document.hidden) { if (picarCamara) cerrarPicar(); }
    else picarSincronizar();
});
