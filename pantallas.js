// =========================================================
// PANTALLAS COMPLETAS (Asistencia, Próximamente, Picar...)
// =========================================================
// Se desliza la página entera y nunca se queda en el tope de arriba. Así el móvil
// no confunde "volver arriba" con "recargar", que cerraba la pantalla.
(function() {
    // De abajo arriba: si hay varias abiertas, manda la última
    var ORDEN = ['modalAsistencia', 'modalProximamente', 'modalPicar', 'modalAfinador', 'modalPartituras', 'modalContratosSS2027', 'modalHistorial'];
    var activa = null;
    var posiciones = {};
    var dedo = null;
    var tocado = false;

    function actualizar() {
        var nueva = null;
        ORDEN.forEach(function(id) {
            if (document.getElementById(id).style.display === 'block') nueva = id;
            else delete posiciones[id];
        });
        if (nueva === activa) return;
        if (activa) document.getElementById(activa).classList.remove('pantalla-activa');
        if (nueva) document.getElementById(nueva).classList.add('pantalla-activa');
        document.body.classList.toggle('con-pantalla', !!nueva);
        activa = nueva;
        // Se coloca en su sitio, y otra vez cuando el móvil ha terminado de pintar y de frenar el desplazamiento
        var altura = posiciones[activa || 'agenda'] || (activa ? 1 : 0);
        tocado = false;
        window.scrollTo(0, altura);
        [50, 200, 400].forEach(function(ms) {
            setTimeout(function() {
                if (!tocado && activa === nueva) window.scrollTo(0, altura);
            }, ms);
        });
    }

    var observador = new MutationObserver(actualizar);
    ORDEN.forEach(function(id) {
        observador.observe(document.getElementById(id), { attributes: true, attributeFilter: ['style'] });
    });

    window.addEventListener('scroll', function() {
        if (activa && window.scrollY < 1) window.scrollTo(0, 1);
        posiciones[activa || 'agenda'] = window.scrollY;
    }, { passive: true });

    document.addEventListener('wheel', function() { tocado = true; }, { passive: true });

    document.addEventListener('touchstart', function(e) {
        tocado = true;
        dedo = e.touches.length === 1 ? e.touches[0].clientY : null;
    }, { passive: true });

    document.addEventListener('touchmove', function(e) {
        if (!activa || dedo === null || e.touches.length !== 1 || !e.cancelable) return;
        if (e.target.closest('.modal, textarea, select, .pt-mandos')) return;
        // Arriba del todo y tirando hacia abajo: es el gesto que recarga
        if (window.scrollY <= 4 && e.touches[0].clientY > dedo) e.preventDefault();
    }, { passive: false });

    // Si aun así la página se recarga, se vuelve a la asistencia, al mismo día y a la misma altura
    var CLAVE = 'bandaPantalla';
    window.addEventListener('pagehide', function() {
        try {
            if (posiciones.modalAsistencia === undefined && activa !== 'modalAsistencia') return sessionStorage.removeItem(CLAVE);
            sessionStorage.setItem(CLAVE, JSON.stringify({
                fecha: document.getElementById('fechaAsistencia').value,
                altura: posiciones.modalAsistencia || 1,
                cuando: Date.now()
            }));
        } catch (err) {}
    });

    var antes = null;
    try {
        antes = JSON.parse(sessionStorage.getItem(CLAVE));
        sessionStorage.removeItem(CLAVE);
    } catch (err) {}
    if (antes && Date.now() - antes.cuando > 20000) antes = null;

    // Se llama cuando ya ha cargado la agenda
    window.recuperarPantalla = function() {
        // Si aún no se sabe quién es, se intenta otra vez al entrar como administrador
        if (!antes || activa || !puedeVerAsistencia()) return;
        var v = antes;
        antes = null;
        abrirPanelAsistencia();
        if (v.fecha && v.fecha !== document.getElementById('fechaAsistencia').value) {
            document.getElementById('fechaAsistencia').value = v.fecha;
            cargarComponentesYAsistencia();
        }
        var intentos = 0;
        var espera = setInterval(function() {
            if (activa !== 'modalAsistencia' || ++intentos > 40) return clearInterval(espera);
            if (!document.querySelector('#listaCornetasAsistencia .item-componente, #listaBateriaAsistencia .item-componente')) return;
            clearInterval(espera);
            tocado = true;
            window.scrollTo(0, v.altura);
        }, 100);
    };
})();

// ---------- Menú lateral ----------
function alternarMenu() {
    if (document.body.classList.contains('menu-abierto')) cerrarMenu();
    else abrirMenu();
}

function abrirMenu() {
    document.body.classList.add('menu-abierto');
    var menu = document.getElementById('menuLateral');
    menu.inert = false;
    var primera = Array.prototype.filter.call(menu.querySelectorAll('.menu-opcion'), function(b) { return b.style.display !== 'none'; })[0];
    if (primera) primera.focus({ preventScroll: true });
    document.getElementById('btnMenu').setAttribute('aria-expanded', 'true');
}

function cerrarMenu() {
    if (!document.body.classList.contains('menu-abierto')) return;
    document.body.classList.remove('menu-abierto');
    document.getElementById('menuLateral').inert = true;
    var btn = document.getElementById('btnMenu');
    btn.setAttribute('aria-expanded', 'false');
    btn.focus({ preventScroll: true });
}

document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') cerrarMenu();
});

// ---------- Aviso de versión nueva ----------
// El móvil guarda la página unos minutos y a veces la deja abierta días. Si en internet hay otra más nueva, sale un botón para actualizar.
(function() {
    var mia = /[?&]v=(\d+)/.exec((document.querySelector('script[src*="pantallas.js"]') || {}).src || ''), ultima = 0;
    if (!mia) return;
    function mirar() {
        if (document.hidden || Date.now() - ultima < 20000 || document.getElementById('avisoVersion')) return;
        ultima = Date.now();
        // «reload» renueva además la copia guardada: así, al actualizar, entra la nueva
        fetch(location.pathname, { cache: 'reload' }).then(function(r) { return r.ok ? r.text() : ''; }).then(function(t) {
            var nueva = /pantallas\.js\?v=(\d+)/.exec(t);
            if (!nueva || +nueva[1] <= +mia[1] || document.getElementById('avisoVersion')) return;
            var b = document.createElement('button');
            b.type = 'button';
            b.id = 'avisoVersion';
            b.textContent = '🔄 Actualizar la aplicación';
            b.onclick = function() { location.reload(); };
            document.body.appendChild(b);
        }).catch(function() {});
    }
    document.addEventListener('visibilitychange', mirar);
    window.addEventListener('pageshow', mirar);
    setInterval(mirar, 120000);
    window.mirarVersion = mirar;
})();
