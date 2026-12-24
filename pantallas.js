// =========================================================
// PANTALLAS COMPLETAS (Asistencia, Próximamente, Picar...)
// =========================================================
// Se desliza la página entera y nunca se queda en el tope de arriba. Así el móvil
// no confunde "volver arriba" con "recargar", que cerraba la pantalla.
(function() {
    // De abajo arriba: si hay varias abiertas, manda la última
    var ORDEN = ['modalAsistencia', 'modalProximamente', 'modalPicar', 'modalContratosSS2027', 'modalHistorial'];
    var activa = null;
    var posiciones = {};
    var dedo = null;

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
        window.scrollTo(0, posiciones[activa || 'agenda'] || (activa ? 1 : 0));
    }

    var observador = new MutationObserver(actualizar);
    ORDEN.forEach(function(id) {
        observador.observe(document.getElementById(id), { attributes: true, attributeFilter: ['style'] });
    });

    window.addEventListener('scroll', function() {
        if (activa && window.scrollY < 1) window.scrollTo(0, 1);
        posiciones[activa || 'agenda'] = window.scrollY;
    }, { passive: true });

    document.addEventListener('touchstart', function(e) {
        dedo = e.touches.length === 1 ? e.touches[0].clientY : null;
    }, { passive: true });

    document.addEventListener('touchmove', function(e) {
        if (!activa || dedo === null || e.touches.length !== 1 || !e.cancelable) return;
        if (e.target.closest('.modal, textarea, select')) return;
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
        if (!antes || activa) return;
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
            window.scrollTo(0, v.altura);
        }, 100);
    };
})();
