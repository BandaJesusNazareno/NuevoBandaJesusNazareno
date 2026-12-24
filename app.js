// SIMULADOR GLOBAL (POLYFILL): Evita que Firebase busque la API Notification nativa y falle en la app
if (typeof window !== 'undefined' && typeof window.Notification === 'undefined') {
    window.Notification = {
        permission: 'granted',
        requestPermission: function() {
            return Promise.resolve('granted');
        }
    };
}

const firebaseConfig = {
    apiKey: "AIzaSyA87GdLbgUDMlE-N_wQtJpLnGFgODA6Mpc",
    authDomain: "bandajesusnazareno2012.firebaseapp.com",
    projectId: "bandajesusnazareno2012",
    storageBucket: "bandajesusnazareno2012.firebasestorage.app",
    messagingSenderId: "330943605319",
    appId: "1:330943605319:web:bff3c29a673d1982af9f62",
    measurementId: "G-RZSLXYPJ2B"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// Usuario administrador de Firebase. La contraseña NO está aquí: la comprueba Firebase.
const ADMIN_EMAIL = "admin@bandajesusnazareno2012.firebaseapp.com";
const eventosRef = db.collection("eventos");
const proximosActosRef = db.collection("proximos_actos");
const contratosSS2027Ref = db.collection("contratos_ss_2027");

var esAdmin = false; // Lo decide Firebase al iniciar sesión
try {
    // Limpia lo que guardaba la versión anterior
    localStorage.removeItem("bandaAdmin");
    localStorage.removeItem("bandaPassword");
} catch (err) {}
var idEventoEditando = null;
var idProximoActoEditando = null;
var idContratoSSEditando = null;
var eventosMap = {};
var proximosActosMap = {};
var contratosSSMap = {};

function actualizarVisibilidadAdmin() {
    document.querySelectorAll(".admin-only").forEach(function(el) {
        if (!esAdmin) {
            el.style.display = "none";
        } else if (el.id === "barraAdminExtra") {
            el.style.display = "flex";
        } else {
            el.style.display = "block";
        }
    });
}

function abrirModalProximamente() {
    if (!esAdmin) return;
    document.getElementById("modalProximamente").style.display = "block";
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    cargarProximosActos();
}

function cerrarModalProximamente() {
    document.getElementById("modalProximamente").style.display = "none";
    document.body.style.overflow = 'auto';
    window.scrollTo(0, 0);
}

function abrirContratosSS2027() {
    if (!esAdmin) return;
    document.getElementById("modalContratosSS2027").style.display = "block";
    cargarContratosSS2027();
}

function cerrarContratosSS2027() {
    document.getElementById("modalContratosSS2027").style.display = "none";
}

// Muestra el texto tal cual, aunque lleve símbolos como < o comillas
function esc(texto) {
    return String(texto === undefined || texto === null ? '' : texto)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Fecha de hoy (AAAA-MM-DD) según la hora del móvil
function fechaHoyLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Ensayos: desaparecen 1 h 30 min después de empezar. Resto: a las 6:00 del día siguiente.
function eventoYaPasado(evento) {
    var f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(evento.fecha || '');
    if (!f) return false;
    var ahora = new Date();
    if (normalizarClaseTipo(evento.tipo) === 'ensayo') {
        // Admite "20:30", "20:30 h", "20.30" y "20 h"
        var h = /(\d{1,2})(?:\s*[:.]\s*(\d{2}))?/.exec(evento.hora || '');
        if (h && +h[1] < 24) {
            return ahora > new Date(+f[1], +f[2] - 1, +f[3], +h[1], +(h[2] || 0) + 90);
        }
    }
    return ahora > new Date(+f[1], +f[2] - 1, +f[3] + 1, 6, 0);
}

// Iconos de las tarjetas
var ICONOS = {
    reloj: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.500"/><path d="M12 6.500V12l3.500 2"/></svg>',
    lapiz: '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="#fff" d="M3 21l1.300-5.300L14.800 5.200l4 4L8.300 19.700z"/><path fill="#f5b942" d="M15.900 4.100l1.500-1.500a1.900 1.900 0 0 1 2.700 0l1.300 1.300a1.900 1.900 0 0 1 0 2.700l-1.500 1.500z"/></svg>',
    cerrar: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>',
    fecha: '<svg class="icono-dato" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="18" rx="3" fill="#2f86e0"/><path d="M2 9h20" stroke="#0b2447" stroke-width="1.500"/><path d="M7 2v4M17 2v4" stroke="#8cc4ff" stroke-width="2.400" stroke-linecap="round"/><path d="M6 13h2.500M10.800 13h2.500M15.500 13H18M6 17.500h2.500M10.800 17.500h2.500M15.500 17.500H18" stroke="#d9ecff" stroke-width="2.200"/></svg>',
    lugar: '<svg class="icono-dato" viewBox="0 0 24 24" aria-hidden="true"><path fill="#f2437b" d="M12 1.500a8 8 0 0 0-8 8c0 5.700 8 13 8 13s8-7.300 8-13a8 8 0 0 0-8-8z"/><circle cx="12" cy="9.500" r="3" fill="#0b1729"/></svg>',
    nota: '<svg class="icono-dato" viewBox="0 0 24 24" aria-hidden="true"><path fill="#e8edf5" d="M4 2h11l5 5v15H4z"/><path fill="#b3bfd1" d="M15 2v5h5z"/><path d="M7 11h9M7 14.500h7M7 18h5" stroke="#e07a2f" stroke-width="1.700"/></svg>'
};

function normalizarClaseTipo(tipo) {
    if (!tipo) return 'evento';
    return tipo
        .toString()
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
}

function formatearFecha(fechaOriginal) {
    if (!fechaOriginal) return '';
    var partes = fechaOriginal.split('-');
    if (partes.length === 3) {
        return partes[2] + '/' + partes[1] + '/' + partes[0];
    }
    return fechaOriginal;
}

function obtenerNombreDia(fechaOriginal) {
    if (!fechaOriginal) return '';
    var partes = fechaOriginal.split('-');
    if (partes.length === 3) {
        var d = new Date(parseInt(partes[0], 10), parseInt(partes[1], 10) - 1, parseInt(partes[2], 10));
        var dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
        return dias[d.getDay()];
    }
    return '';
}

function pedirClave() {
    if (esAdmin) {
        // Si ya es administrador, abrimos el menú independiente para cerrar sesión
        document.getElementById("modalMenuAdmin").style.display = "flex";
        document.body.style.overflow = 'hidden';
    } else {
        document.getElementById("inputClave").value = "";
        document.getElementById("modalClave").style.display = "flex";
        document.body.style.overflow = 'hidden';
    }
}

function cerrarModal(idModal) {
    document.getElementById(idModal).style.display = "none";
    var hayPantallaCompleta =
        document.getElementById('modalAsistencia').style.display === 'block' ||
        document.getElementById('modalProximamente').style.display === 'block' ||
        document.getElementById('modalContratosSS2027').style.display === 'block';

    if (!hayPantallaCompleta && document.querySelectorAll('.modal[style*="flex"]').length === 0) {
        document.body.style.overflow = 'auto';
    }
}

function cerrarModalAsistencia() {
    document.getElementById('modalAsistencia').style.display = 'none';
    document.body.style.overflow = 'auto';
    window.scrollTo(0, 0);
}

function mensajeErrorAcceso(err) {
    switch (err && err.code) {
        case 'auth/wrong-password':
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
        case 'auth/user-not-found':
            return 'Contraseña incorrecta';
        case 'auth/too-many-requests':
            return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
        case 'auth/network-request-failed':
            return 'No hay conexión. Comprueba tu internet.';
        case 'auth/operation-not-allowed':
        case 'auth/configuration-not-found':
            return 'Falta activar el acceso con correo y contraseña en Firebase.';
        case 'auth/weak-password':
        case 'auth/password-does-not-meet-requirements':
            return 'La contraseña nueva es demasiado débil. Prueba con una más larga.';
        default:
            return 'No se ha podido completar: ' + ((err && (err.code || err.message)) || 'error desconocido');
    }
}

function validarClave(e) {
    if (e) e.preventDefault();
    var clave = document.getElementById("inputClave").value;
    var boton = document.getElementById("btnEntrarAdmin");
    if (!clave || boton.disabled) return;

    var tipoSesion = document.getElementById("recordarClave").checked ? 'local' : 'session';
    boton.disabled = true;

    auth.setPersistence(tipoSesion).then(function() {
        return auth.signInWithEmailAndPassword(ADMIN_EMAIL, clave);
    }).then(function() {
        document.getElementById("inputClave").value = "";
        cerrarModal("modalClave");
    }).catch(function(err) {
        alert(mensajeErrorAcceso(err));
    }).then(function() {
        boton.disabled = false;
    });
}

function cerrarSesionAdmin() {
    auth.signOut().then(function() {
        cerrarModal('modalMenuAdmin');
    }).catch(function(err) {
        alert(mensajeErrorAcceso(err));
    });
}

function abrirCambioClave() {
    document.getElementById("formCambioClave").reset();
    cerrarModal('modalMenuAdmin');
    document.getElementById("modalCambioClave").style.display = "flex";
    document.body.style.overflow = 'hidden';
}

function cambiarClave(e) {
    if (e) e.preventDefault();
    var actual = document.getElementById("claveActual").value;
    var nueva = document.getElementById("claveNueva").value;
    if (nueva.length < 10) {
        alert("La contraseña nueva debe tener al menos 10 caracteres.");
        return;
    }
    if (nueva !== document.getElementById("claveNueva2").value) {
        alert("Las dos contraseñas nuevas no coinciden.");
        return;
    }
    var usuario = auth.currentUser;
    if (!usuario) return;

    usuario.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(ADMIN_EMAIL, actual)).then(function() {
        return usuario.updatePassword(nueva);
    }).then(function() {
        document.getElementById("formCambioClave").reset();
        cerrarModal('modalCambioClave');
        alert("Contraseña cambiada.");
    }).catch(function(err) {
        alert(mensajeErrorAcceso(err));
    });
}

// Firebase avisa aquí al entrar, al salir y al abrir la app con la sesión guardada
auth.onAuthStateChanged(function(usuario) {
    var ahoraEsAdmin = !!usuario && usuario.email === ADMIN_EMAIL;
    if (ahoraEsAdmin === esAdmin) return;
    esAdmin = ahoraEsAdmin;

    if (esAdmin) {
        crearBotonFlotante();
    } else {
        var btnFlotante = document.getElementById("btnFlotanteAgregar");
        if (btnFlotante) btnFlotante.remove();
        ['panelAdmin', 'modalFormContratoSS', 'modalFormProximoActo', 'modalCambioClave'].forEach(cerrarModal);
        document.getElementById("listaContratosSS2027").innerHTML = "";
        document.getElementById("listaProximosActos").innerHTML = "";
        cerrarContratosSS2027();
        if (document.getElementById("modalProximamente").style.display === "block") cerrarModalProximamente();
    }

    actualizarVisibilidadAdmin();
    escucharEventos();
    if (document.getElementById("modalAsistencia").style.display === "block") {
        cargarComponentesYAsistencia();
    }
});

function crearBotonFlotante() {
    if (document.getElementById("btnFlotanteAgregar")) return;
    var btn = document.createElement("button");
    btn.id = "btnFlotanteAgregar";
    btn.innerHTML = "+";
    btn.title = "Añadir acto";
    btn.onclick = function() {
        abrirFormularioDirecto();
    };
    document.body.appendChild(btn);
}

function abrirFormularioDirecto() {
    if (esAdmin) {
        idEventoEditando = null;
        document.getElementById("formEvento").reset();
        document.getElementById("tituloPanelAdmin").innerText = "Añadir Nuevo Acto";
        document.getElementById("panelAdmin").style.display = "flex";
        document.body.style.overflow = 'hidden';
    } else {
        pedirClave();
    }
}

// =========================================================
// GESTIÓN DE CONTRATOS SEMANA SANTA 2027 (AL PINCHAR LA FOTO)
// =========================================================
function abrirFormContratoSS() {
    if (!esAdmin) return;
    idContratoSSEditando = null;
    document.getElementById("formContratoSS").reset();
    document.getElementById("tituloModalContratoSS").innerText = "Añadir Contrato Semana Santa 2027";
    document.getElementById("modalFormContratoSS").style.display = "flex";
}

function cargarEdicionContratoSS(id) {
    if (!esAdmin) return;
    var c = contratosSSMap[id];
    if (!c) return;

    idContratoSSEditando = id;
    document.getElementById("tituloModalContratoSS").innerText = "Editar Contrato Semana Santa 2027";
    document.getElementById("jornadaContratoSS").value = c.jornada || "Domingo de Ramos";
    document.getElementById("fechaContratoSS").value = c.fecha || "";
    document.getElementById("hermandadContratoSS").value = c.hermandad || "";
    document.getElementById("localidadContratoSS").value = c.localidad || "";
    document.getElementById("horarioContratoSS").value = c.horario || "";
    document.getElementById("detallesContratoSS").value = c.detalles || "";

    document.getElementById("modalFormContratoSS").style.display = "flex";
}

function guardarContratoSS(e) {
    if (e) e.preventDefault();
    if (!esAdmin) return;

    var datos = {
        jornada: document.getElementById("jornadaContratoSS").value,
        fecha: document.getElementById("fechaContratoSS").value,
        hermandad: document.getElementById("hermandadContratoSS").value,
        localidad: document.getElementById("localidadContratoSS").value,
        horario: document.getElementById("horarioContratoSS").value,
        detalles: document.getElementById("detallesContratoSS").value
    };

    if (idContratoSSEditando) {
        contratosSS2027Ref.doc(idContratoSSEditando).update(datos)
            .then(function() {
                idContratoSSEditando = null;
                document.getElementById("formContratoSS").reset();
                cerrarModal('modalFormContratoSS');
                cargarContratosSS2027();
            })
            .catch(function(err) { alert("Error: " + err.message); });
    } else {
        contratosSS2027Ref.add(datos)
            .then(function() {
                document.getElementById("formContratoSS").reset();
                cerrarModal('modalFormContratoSS');
                cargarContratosSS2027();
            })
            .catch(function(err) { alert("Error: " + err.message); });
    }
}

function borrarContratoSS(id) {
    if (!esAdmin) return;
    if (confirm("¿Seguro que quieres eliminar este contrato de Semana Santa 2027?")) {
        contratosSS2027Ref.doc(id).delete()
            .then(function() { cargarContratosSS2027(); })
            .catch(function(err) { alert("Error al eliminar: " + err.message); });
    }
}

function cargarContratosSS2027() {
    var contenedor = document.getElementById("listaContratosSS2027");
    if (!contenedor) return;

    contratosSS2027Ref.get().then(function(snapshot) {
        contenedor.innerHTML = "";
        contratosSSMap = {};

        if (snapshot.empty) {
            contenedor.innerHTML = '<p style="text-align:center; color:#94a3b8; font-size:0.9rem; padding:20px 0;">Aún no hay contratos añadidos para Semana Santa 2027.</p>';
            return;
        }

        var arr = [];
        snapshot.forEach(function(doc) {
            var d = doc.data();
            d.id = doc.id;
            contratosSSMap[doc.id] = d;
            arr.push(d);
        });

        arr.sort(function(a, b) {
            if (!a.fecha) return 1;
            if (!b.fecha) return -1;
            return a.fecha.localeCompare(b.fecha);
        });

        arr.forEach(function(c) {
            var fechaFmt = formatearFecha(c.fecha);
            var card = document.createElement("div");
            card.className = "tarjeta-evento";
            card.innerHTML =
                '<img src="sombra-escudo.webp" alt="" aria-hidden="true" class="escudo-marca-agua">' +
                '<div class="tarjeta-cabecera">' +
                    '<span class="badge jornada-ss">' + esc(c.jornada || 'Semana Santa') + '</span>' +
                    '<div class="tarjeta-acciones">' +
                        '<button type="button" class="btn-accion-acto" onclick="cargarEdicionContratoSS(\'' + c.id + '\')" title="Editar">' + ICONOS.lapiz + '</button>' +
                        '<button type="button" class="btn-accion-acto btn-eliminar-acto" onclick="borrarContratoSS(\'' + c.id + '\')" title="Eliminar">' + ICONOS.cerrar + '</button>' +
                    '</div>' +
                '</div>' +
                '<h3 class="tarjeta-titulo">' + esc(c.hermandad || '') + '</h3>' +
                '<p class="tarjeta-dato">' + ICONOS.fecha + '<span><strong>Fecha:</strong> ' + fechaFmt + '</span></p>' +
                (c.horario ? '<p class="tarjeta-dato"><span class="icono-dato icono-oro">' + ICONOS.reloj + '</span><span><strong>Horario:</strong> ' + esc(c.horario) + '</span></p>' : '') +
                '<p class="tarjeta-dato">' + ICONOS.lugar + '<span><strong>Localidad:</strong> ' + esc(c.localidad || '') + '</span></p>' +
                (c.detalles ? '<p class="tarjeta-dato">' + ICONOS.nota + '<span>' + esc(c.detalles) + '</span></p>' : '');
            contenedor.appendChild(card);
        });
    }).catch(function(err) {
        console.error("Error cargando contratos SS 2027:", err);
    });
}

// =========================================================
// GESTIÓN DE PRÓXIMOS ACTOS (CONCIERTOS, PROCESIONES, CRUCES)
// =========================================================
function abrirFormProximoActo() {
    if (!esAdmin) return;
    idProximoActoEditando = null;
    document.getElementById("formProximoActo").reset();
    document.getElementById("tituloModalProximoActo").innerText = "Nuevo Acto Próximo";
    document.getElementById("modalFormProximoActo").style.display = "flex";
}

function cargarEdicionProximoActo(id) {
    if (!esAdmin) return;
    var act = proximosActosMap[id];
    if (!act) return;

    idProximoActoEditando = id;
    document.getElementById("tituloModalProximoActo").innerText = "Editar Acto Próximo";
    document.getElementById("tituloProximoActo").value = act.titulo || "";
    document.getElementById("tipoProximoActo").value = act.tipo || "Concierto";
    document.getElementById("horaProximoActo").value = act.hora || "";
    document.getElementById("fechaProximoActo").value = act.fecha || "";
    document.getElementById("lugarProximoActo").value = act.lugar || "";
    document.getElementById("detallesProximoActo").value = act.detalles || "";

    document.getElementById("modalFormProximoActo").style.display = "flex";
}

function guardarProximoActo(e) {
    if (e) e.preventDefault();
    if (!esAdmin) return;

    var datos = {
        titulo: document.getElementById("tituloProximoActo").value,
        tipo: document.getElementById("tipoProximoActo").value,
        hora: document.getElementById("horaProximoActo").value,
        fecha: document.getElementById("fechaProximoActo").value,
        lugar: document.getElementById("lugarProximoActo").value,
        detalles: document.getElementById("detallesProximoActo").value
    };

    if (idProximoActoEditando) {
        proximosActosRef.doc(idProximoActoEditando).update(datos)
            .then(function() {
                idProximoActoEditando = null;
                document.getElementById("formProximoActo").reset();
                cerrarModal('modalFormProximoActo');
                cargarProximosActos();
            })
            .catch(function(err) { alert("Error: " + err.message); });
    } else {
        proximosActosRef.add(datos)
            .then(function() {
                document.getElementById("formProximoActo").reset();
                cerrarModal('modalFormProximoActo');
                cargarProximosActos();
            })
            .catch(function(err) { alert("Error: " + err.message); });
    }
}

function borrarProximoActo(id) {
    if (!esAdmin) return;
    if (confirm("¿Seguro que quieres eliminar este acto próximo?")) {
        proximosActosRef.doc(id).delete()
            .then(function() { cargarProximosActos(); })
            .catch(function(err) { alert("Error al eliminar: " + err.message); });
    }
}

function cargarProximosActos() {
    var contenedor = document.getElementById("listaProximosActos");
    if (!contenedor) return;

    proximosActosRef.get().then(function(snapshot) {
        contenedor.innerHTML = "";
        proximosActosMap = {};

        if (snapshot.empty) {
            contenedor.innerHTML = '<p style="text-align:center; color:#94a3b8; font-size:0.88rem; padding:15px 0;">No hay conciertos ni Cruces de Mayo apuntados todavía.</p>';
            return;
        }

        var arr = [];
        snapshot.forEach(function(doc) {
            var d = doc.data();
            d.id = doc.id;
            proximosActosMap[doc.id] = d;
            arr.push(d);
        });

        arr.sort(function(a, b) {
            if (!a.fecha) return 1;
            if (!b.fecha) return -1;
            return a.fecha.localeCompare(b.fecha);
        });

        arr.forEach(function(act) {
            var fechaFmt = formatearFecha(act.fecha);
            var nombreDia = obtenerNombreDia(act.fecha);
            var spanDia = nombreDia ? ' <span class="tarjeta-dia">(' + nombreDia + ')</span>' : '';
            var claseTipo = normalizarClaseTipo(act.tipo);

            var card = document.createElement("div");
            card.className = "tarjeta-evento";
            card.innerHTML =
                '<img src="sombra-escudo.webp" alt="" aria-hidden="true" class="escudo-marca-agua">' +
                '<div class="tarjeta-cabecera">' +
                    '<span class="badge ' + claseTipo + '">' + esc(act.tipo || 'Acto') + '</span>' +
                    '<div class="tarjeta-acciones">' +
                        (act.hora ? '<span class="pildora-hora">' + ICONOS.reloj + '<span>' + esc(act.hora) + '</span></span>' : '') +
                        '<button type="button" class="btn-accion-acto" onclick="cargarEdicionProximoActo(\'' + act.id + '\')" title="Editar">' + ICONOS.lapiz + '</button>' +
                        '<button type="button" class="btn-accion-acto btn-eliminar-acto" onclick="borrarProximoActo(\'' + act.id + '\')" title="Eliminar">' + ICONOS.cerrar + '</button>' +
                    '</div>' +
                '</div>' +
                '<h3 class="tarjeta-titulo">' + esc(act.titulo || '') + '</h3>' +
                '<p class="tarjeta-dato">' + ICONOS.fecha + '<span><strong>Fecha:</strong> ' + fechaFmt + spanDia + '</span></p>' +
                '<p class="tarjeta-dato">' + ICONOS.lugar + '<span><strong>Lugar:</strong> ' + esc(act.lugar || '') + '</span></p>' +
                (act.detalles ? '<p class="tarjeta-dato">' + ICONOS.nota + '<span>' + esc(act.detalles) + '</span></p>' : '');
            contenedor.appendChild(card);
        });
    }).catch(function(err) {
        console.error("Error cargando próximos actos:", err);
    });
}

var dejarDeEscucharEventos = null;

function escucharEventos() {
    if (dejarDeEscucharEventos) dejarDeEscucharEventos();
    dejarDeEscucharEventos = eventosRef.onSnapshot(function(snapshot) {
        var lista = document.getElementById("listaEventos");
        if (!lista) return;
        
        lista.innerHTML = "";
        eventosMap = {};

        if (snapshot.empty) {
            lista.innerHTML = "<p style='text-align:center;'>No hay eventos programados.</p>";
            return;
        }

        var eventosArr = [];
        snapshot.forEach(function(docSnapshot) {
            var data = docSnapshot.data();
            var id = docSnapshot.id;
            eventosMap[id] = data;
            data.id = id;
            eventosArr.push(data);
        });

        eventosArr.sort(function(a, b) {
            if (!a.fecha) return 1;
            if (!b.fecha) return -1;
            return a.fecha.localeCompare(b.fecha);
        });

        eventosArr.forEach(function(evento) {
            if (eventoYaPasado(evento)) return;

            var tarjeta = document.createElement("div");
            tarjeta.className = "tarjeta-evento";
            var fechaFormateada = formatearFecha(evento.fecha);
            var nombreDia = obtenerNombreDia(evento.fecha);
            var spanDia = nombreDia ? ' <span class="tarjeta-dia">(' + nombreDia + ')</span>' : '';
            var claseTipo = normalizarClaseTipo(evento.tipo);

            var htmlTarjeta = '<img src="sombra-escudo.webp" alt="" aria-hidden="true" class="escudo-marca-agua">' +
                '<div class="tarjeta-cabecera">' +
                '<span class="badge ' + claseTipo + '">' + esc(evento.tipo || 'Evento') + '</span>' +
                '<div class="tarjeta-acciones">' +
                (evento.hora ? '<span class="pildora-hora">' + ICONOS.reloj + '<span>' + esc(evento.hora) + '</span></span>' : '');

            if (esAdmin) {
                htmlTarjeta += '<button type="button" class="btn-accion-acto" onclick="cargarEdicionEvento(\'' + evento.id + '\')" title="Editar acto">' + ICONOS.lapiz + '</button>' +
                               '<button type="button" class="btn-accion-acto btn-eliminar-acto" onclick="borrarEvento(\'' + evento.id + '\')" title="Eliminar acto">' + ICONOS.cerrar + '</button>';
            }

            htmlTarjeta += '</div></div>' +
                '<h3 class="tarjeta-titulo">' + esc(evento.titulo || '') + '</h3>' +
                '<p class="tarjeta-dato">' + ICONOS.fecha + '<span><strong>Fecha:</strong> ' + fechaFormateada + spanDia + '</span></p>' +
                '<p class="tarjeta-dato">' + ICONOS.lugar + '<span><strong>Lugar:</strong> ' + esc(evento.lugar || '') + '</span></p>';

            if (evento.detalles) {
                htmlTarjeta += '<p class="tarjeta-dato">' + ICONOS.nota + '<span>' + esc(evento.detalles) + '</span></p>';
            }

            tarjeta.innerHTML = htmlTarjeta;
            lista.appendChild(tarjeta);
        });

        if (!lista.children.length) {
            lista.innerHTML = "<p style='text-align:center;'>No hay eventos programados.</p>";
        }
    }, function(err) {
        console.error("Error cargando la agenda:", err);
        var lista = document.getElementById("listaEventos");
        if (lista) lista.innerHTML = "<p style='text-align:center;'>No se ha podido cargar la agenda. Comprueba tu conexión.</p>";
    });
}

escucharEventos();

function cargarEdicionEvento(id) {
    if (!esAdmin) return;
    var evento = eventosMap[id];
    if (!evento) return;

    idEventoEditando = id;
    document.getElementById("tituloPanelAdmin").innerText = "Editar Acto";
    document.getElementById("tituloEvento").value = evento.titulo || "";
    document.getElementById("tipoEvento").value = evento.tipo || "Ensayo";
    document.getElementById("horaEvento").value = evento.hora || "";
    document.getElementById("fechaEvento").value = evento.fecha || "";
    document.getElementById("lugarEvento").value = evento.lugar || "";
    document.getElementById("detallesEvento").value = evento.detalles || "";

    document.getElementById("panelAdmin").style.display = "flex";
    document.body.style.overflow = 'hidden';
}

function guardarEvento(e) {
    if (e) e.preventDefault();
    if (!esAdmin) {
        alert("Acceso denegado");
        return;
    }
    
    var datosEvento = {
        titulo: document.getElementById("tituloEvento").value,
        tipo: document.getElementById("tipoEvento").value,
        hora: document.getElementById("horaEvento").value,
        fecha: document.getElementById("fechaEvento").value,
        lugar: document.getElementById("lugarEvento").value,
        detalles: document.getElementById("detallesEvento").value
    };

    if (idEventoEditando) {
        eventosRef.doc(idEventoEditando).update(datosEvento)
            .then(function() {
                idEventoEditando = null;
                document.getElementById("formEvento").reset();
                cerrarModal('panelAdmin');
            })
            .catch(function(error) { alert("Error: " + error.message); });
    } else {
        eventosRef.add(datosEvento)
            .then(function() {
                document.getElementById("formEvento").reset();
                cerrarModal('panelAdmin');
            })
            .catch(function(error) { alert("Error: " + error.message); });
    }
}

function borrarEvento(id) {
    if (!esAdmin) return;
    if (confirm("¿Seguro que quieres eliminar este acto?")) {
        eventosRef.doc(id).delete().catch(function(error) {
            alert("Error al eliminar: " + error.message);
        });
    }
}

function abrirPanelAsistencia() {
    var hoy = fechaHoyLocal();
    var inputFecha = document.getElementById('fechaAsistencia');
    if (inputFecha) {
        inputFecha.value = hoy;
    }
    
    var inputBuscador = document.getElementById('buscadorMusico');
    if (inputBuscador) {
        inputBuscador.value = '';
    }
    
    document.getElementById('modalAsistencia').style.display = 'block';
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    
    var seccionAdmin = document.getElementById('adminSeccionComponentes');
    if (seccionAdmin) {
        seccionAdmin.style.display = esAdmin ? 'block' : 'none';
    }
    
    cargarComponentesYAsistencia();
}

function verificarActoEnFecha(fechaSeleccionada) {
    var contenedorIndicador = document.getElementById('indicadorActoDia');
    if (!contenedorIndicador) return;
    
    contenedorIndicador.innerHTML = '';

    var eventoEncontrado = null;
    for (var id in eventosMap) {
        if (eventosMap[id].fecha === fechaSeleccionada) {
            eventoEncontrado = eventosMap[id];
            break;
        }
    }

    if (eventoEncontrado) {
        var tipo = eventoEncontrado.tipo || 'Evento';
        var tipoClase = normalizarClaseTipo(tipo);
        var titulo = eventoEncontrado.titulo || '';
        var hora = eventoEncontrado.hora || '';

        var htmlBadge = '<div style="display: flex; align-items: center; justify-content: space-between; background: rgba(255,255,255,0.05); padding: 8px 12px; border-radius: 6px; border-left: 4px solid var(--color-secundario);">' +
            '<div style="display: flex; align-items: center; gap: 8px;">' +
                '<span class="badge ' + tipoClase + '">' + esc(tipo) + '</span>' +
                '<span style="color: #fff; font-size: 0.9rem; font-weight: 600;">' + esc(titulo) + '</span>' +
            '</div>' +
            '<span style="color: var(--color-secundario); font-size: 0.85rem; font-weight: 700;">' + esc(hora) + '</span>' +
        '</div>';

        contenedorIndicador.innerHTML = htmlBadge;
    } else {
        contenedorIndicador.innerHTML = '<span style="color: #94a3b8; font-size: 0.8rem; font-style: italic;">No hay ningún acto oficial registrado para este día.</span>';
    }
}

// Función para mostrar el mensaje emergente flotante (Toast)
function mostrarToastHonor(nombreMusico) {
    var toast = document.getElementById('toastHonor');
    if (!toast) return;
    toast.innerHTML = '⭐ <strong>' + esc(nombreMusico) + '</strong> es Músico de Honor';
    toast.classList.add('mostrar');
    
    if (window.timerToast) clearTimeout(window.timerToast);
    window.timerToast = setTimeout(function() {
        toast.classList.remove('mostrar');
    }, 2000);
}

// Filtrar músicos en tiempo real
function filtrarMusicos() {
    var textoBusqueda = document.getElementById('buscadorMusico').value.toLowerCase().trim();
    var elementos = document.querySelectorAll('.item-componente');

    elementos.forEach(function(el) {
        var spanNombre = el.querySelector('span');
        if (spanNombre) {
            var nombreMusico = spanNombre.innerText.toLowerCase();
            if (nombreMusico.includes(textoBusqueda)) {
                el.style.display = 'flex';
            } else {
                el.style.display = 'none';
            }
        }
    });
}

// Marcar o desmarcar Músico de Honor de forma permanente en Firestore
function toggleMusicoHonor(idComp, estadoActual) {
    if (!esAdmin) return;
    
    var nuevoEstado = !estadoActual;
    
    db.collection("componentes").doc(idComp).update({
        esHonor: nuevoEstado
    }).then(function() {
        cargarComponentesYAsistencia();
    }).catch(function(error) {
        console.error("Error al actualizar Músico de Honor:", error);
        alert("Ocurrió un error al actualizar el estado.");
    });
}

var numCargaAsistencia = 0;

function cargarComponentesYAsistencia() {
    var fechaSeleccionada = document.getElementById('fechaAsistencia').value;
    if (!fechaSeleccionada) return;

    var estaCarga = ++numCargaAsistencia;

    verificarActoEnFecha(fechaSeleccionada);

    var numSel = parseInt(fechaSeleccionada.replace(/-/g, ''), 10);

    var tiposPorFecha = {};
    for (var idEv in eventosMap) {
        var ev = eventosMap[idEv];
        if (ev.fecha && ev.tipo) {
            tiposPorFecha[ev.fecha] = normalizarClaseTipo(ev.tipo);
        }
    }

    db.collection("asistencias").get().then(function(snapshotAsistencias) {
        var conteoPorTipo = {}; 

        snapshotAsistencias.forEach(function(docAsis) {
            var fechaAsis = docAsis.id;
            var tipoDeEseDia = tiposPorFecha[fechaAsis] || 'ensayo';
            
            var datosAsis = docAsis.data();
            var regs = datosAsis.registros || {};
            for (var idC in regs) {
                if (!conteoPorTipo[idC]) {
                    conteoPorTipo[idC] = {};
                }
                if (!conteoPorTipo[idC][tipoDeEseDia]) {
                    conteoPorTipo[idC][tipoDeEseDia] = { asiste: 0, no: 0 };
                }
                if (regs[idC] === 'asiste') {
                    conteoPorTipo[idC][tipoDeEseDia].asiste++;
                } else if (regs[idC] === 'no') {
                    conteoPorTipo[idC][tipoDeEseDia].no++;
                }
            }
        });

        db.collection("componentes").get().then(function(querySnapshot) {
            var componentesArr = [];
            querySnapshot.forEach(function(resDoc) {
                var data = resDoc.data();
                data.id = resDoc.id;
                componentesArr.push(data);
            });

            componentesArr.sort(function(a, b) {
                var tA = a.creadoEn || 0;
                var tB = b.creadoEn || 0;
                return tA - tB;
            });

            var cornetasHTML = '';
            var bateriaHTML = '';
            
            var totalMusicos = 0;
            var totalPresentes = 0;
            var totalAusentes = 0;

            db.collection("asistencias").doc(fechaSeleccionada).get().then(function(asistenciaDoc) {
                if (estaCarga !== numCargaAsistencia) return; // Ya hay una carga más reciente

                var registrosAsistencia = asistenciaDoc.exists ? asistenciaDoc.data().registros || {} : {};

                componentesArr.forEach(function(comp) {
                    var idComp = comp.id;
                    
                    var fechaAltaStr = comp.fechaAlta || "2024-01-01";
                    if (fechaAltaStr.includes('/')) {
                        var p = fechaAltaStr.split('/');
                        fechaAltaStr = p[2] + '-' + p[1] + '-' + p[0];
                    }
                    var numAlta = parseInt(fechaAltaStr.replace(/-/g, ''), 10);

                    if (numSel < numAlta) {
                        return; 
                    }

                    var estado = registrosAsistencia[idComp] || ''; 

                    totalMusicos++;
                    if (estado === 'asiste') {
                        totalPresentes++;
                    } else if (estado === 'no') {
                        totalAusentes++;
                    }

                    var tiposDelMusico = conteoPorTipo[idComp] || {};
                    var tiposDisponibles = ['ensayo', 'procesion', 'reunion', 'concierto', 'pasacalle', 'reyes-magos'];
                    var badgesHTML = '';

                    for (var i = 0; i < tiposDisponibles.length; i++) {
                        var t = tiposDisponibles[i];
                        var statsTipo = tiposDelMusico[t] || { asiste: 0, no: 0 };
                        
                        if (statsTipo.asiste > 0 || statsTipo.no > 0) {
                            badgesHTML += '<span class="badge ' + t + '" style="font-size: 0.7rem; padding: 3px 7px; margin: 2px 3px 2px 0; display: inline-block;">' + t.toUpperCase().substring(0,3) + ' A:' + statsTipo.asiste + ' F:' + statsTipo.no + '</span>';
                        }
                    }

                    if (!badgesHTML) {
                        badgesHTML = '<span class="badge ensayo" style="font-size: 0.7rem; padding: 3px 7px; margin: 2px 3px 2px 0; display: inline-block;">ENS A:0 F:0</span>';
                    }

                    var esHonor = comp.esHonor === true;
                    var estiloNombre = esHonor ? 'color: #D4AF37; font-weight: 600;' : 'color: #fff; font-weight: 500;';
                    var iconoHonor = esHonor ? ' <span class="estrella-nombre" onclick="mostrarToastHonor(\'' + esc(String(comp.nombre || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'")) + '\')" title="Pulsa para ver reconocimiento">⭐</span>' : '';

                    var htmlItem = '<div class="item-componente" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 6px; border-bottom: 1px solid rgba(255,255,255,0.08);">' +
                        '<div style="display: flex; flex-direction: column; gap: 6px; flex: 1; padding-right: 8px;">' +
                            '<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">' +
                                '<span style="' + estiloNombre + ' font-size: 0.95rem;">' + esc(comp.nombre) + iconoHonor + '</span>' +
                            '</div>' +
                            '<div style="display: flex; flex-wrap: wrap; gap: 2px;">' + badgesHTML + '</div>' +
                        '</div>' +
                        '<div class="acciones-asistencia" style="display: flex; gap: 6px; align-items: center; flex-shrink: 0;">';

                    if (esAdmin) {
                        var claseHonorActiva = esHonor ? 'activo-honor' : '';
                        htmlItem += '<button type="button" class="btn-honor ' + claseHonorActiva + '" onclick="toggleMusicoHonor(\'' + idComp + '\', ' + esHonor + ')" title="Marcar como Músico de Honor">⭐</button>' +
                                    '<button type="button" class="btn-asiste ' + (estado === 'asiste' ? 'activo' : '') + '" onclick="marcarAsistenciaDirecto(event, \'' + idComp + '\', \'asiste\')">Sí</button>' +
                                    '<button type="button" class="btn-no-asiste ' + (estado === 'no' ? 'activo' : '') + '" onclick="marcarAsistenciaDirecto(event, \'' + idComp + '\', \'no\')">No</button>' +
                                    '<button type="button" class="btn-borrar-componente" onclick="eliminarComponente(\'' + idComp + '\')" title="Dar de baja" style="background:none; border:none; cursor:pointer; font-size: 1rem;">🗑️</button>';
                    } else {
                        if (estado === 'asiste') {
                            htmlItem += '<span class="asistencia-badge-si">SÍ</span>';
                        } else if (estado === 'no') {
                            htmlItem += '<span class="asistencia-badge-no">NO</span>';
                        } else {
                            htmlItem += '<span style="color: #94a3b8; font-size: 0.85rem; font-style: italic;">Sin registrar</span>';
                        }
                    }

                    htmlItem += '</div></div>';

                    if (comp.seccion === 'corneta') {
                        cornetasHTML += htmlItem;
                    } else {
                        bateriaHTML += htmlItem;
                    }
                });

                document.getElementById('totalMusicosCount').innerText = totalMusicos;
                document.getElementById('totalPresentesCount').innerText = totalPresentes;
                document.getElementById('totalAusentesCount').innerText = totalAusentes;

                document.getElementById('listaCornetasAsistencia').innerHTML = cornetasHTML || '<p style="color:#64748b; font-size:0.85rem;">No hay cornetas registradas para esta fecha.</p>';
                document.getElementById('listaBateriaAsistencia').innerHTML = bateriaHTML || '<p style="color:#64748b; font-size:0.85rem;">No hay batería/tambores registrados para esta fecha.</p>';
                
                var inputBuscador = document.getElementById('buscadorMusico');
                if (inputBuscador && inputBuscador.value.trim() !== '') {
                    filtrarMusicos();
                }
            });
        }).catch(function(error) {
            console.error("Error al cargar componentes:", error);
        });
    }).catch(function(error) {
        console.error("Error al cargar histórico de asistencias:", error);
    });
}

function marcarAsistenciaDirecto(e, idComp, estado) {
    if (!esAdmin) return;
    var fechaSeleccionada = document.getElementById('fechaAsistencia').value;
    if (!fechaSeleccionada) return;

    var ref = db.collection("asistencias").doc(fechaSeleccionada);
    // Guarda solo la marca de este músico, sin pisar las de los demás
    var registro = {};
    registro[idComp] = estado;
    ref.set({ fecha: fechaSeleccionada, registros: registro }, { merge: true }).then(function() {
        cargarComponentesYAsistencia();
    }).catch(function(error) {
        console.error("Error al actualizar asistencia:", error);
        alert("No se ha podido guardar la asistencia. Inténtalo de nuevo.");
    });
}

function cargarAsistenciaFecha() {
    cargarComponentesYAsistencia();
}

function agregarComponente() {
    if (!esAdmin) return;
    var nombre = document.getElementById('nuevoNombreComponente').value.trim();
    var seccion = document.getElementById('nuevoSeccionComponente').value;

    if (!nombre) {
        alert("Por favor, escribe el nombre del componente.");
        return;
    }

    var hoy = new Date();
    var anio = hoy.getFullYear();
    var mes = String(hoy.getMonth() + 1).padStart(2, '0');
    var dia = String(hoy.getDate()).padStart(2, '0');
    var fechaAltaISO = anio + '-' + mes + '-' + dia;

    db.collection("componentes").add({ 
        nombre: nombre, 
        seccion: seccion,
        fechaAlta: fechaAltaISO,
        creadoEn: Date.now() 
    }).then(function() {
        document.getElementById('nuevoNombreComponente').value = '';
        cargarComponentesYAsistencia();
    }).catch(function(error) {
        console.error("Error al añadir componente:", error);
    });
}

function eliminarComponente(idComp) {
    if (!esAdmin) return;
    
    var confirmacion = prompt("⚠️ ATENCIÓN: Vas a dar de baja a este componente de la banda.\n\nPara confirmar, escribe la palabra 'borrar' a continuación:");
    
    if (confirmacion && confirmacion.trim().toLowerCase() === "borrar") {
        db.collection("componentes").doc(idComp).delete().then(function() {
            cargarComponentesYAsistencia();
        }).catch(function(error) {
            console.error("Error al eliminar componente:", error);
            alert("Ocurrió un error al intentar eliminar el componente.");
        });
    } else if (confirmacion !== null) {
        alert("La palabra introducida no es correcta. No se ha eliminado al componente.");
    }
}

// Al llegar la medianoche pasa al día nuevo, pero solo si se estaba viendo el día de hoy.
// Si se ha elegido otra fecha a mano, no se toca.
function iniciarVigilanteDeDia() {
    var diaAnterior = fechaHoyLocal();
    setInterval(function() {
        var hoy = fechaHoyLocal();
        if (hoy === diaAnterior) return;
        var ayer = diaAnterior;
        diaAnterior = hoy;
        var modalAsistencia = document.getElementById('modalAsistencia');
        if (modalAsistencia && modalAsistencia.style.display === 'block') {
            var inputFecha = document.getElementById('fechaAsistencia');
            
            if (inputFecha && inputFecha.value === ayer) {
                inputFecha.value = hoy;
                cargarComponentesYAsistencia();
            }
        }
    }, 60000); 
}

iniciarVigilanteDeDia();

// --- NOTIFICACIONES PUSH (FCM) ---
var messaging = null;
try {
    messaging = firebase.messaging();
} catch (err) {
    console.log('Este navegador no admite avisos:', err);
}

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('firebase-messaging-sw.js').catch(function(err) {
        console.log('Falló el registro del Service Worker:', err);
    });
}

function marcarCampanaActiva() {
    var btnNotif = document.getElementById('btnNotificaciones');
    if (btnNotif) {
        btnNotif.classList.add('activa');
        btnNotif.title = 'Avisos activos';
    }
}

function apuntarMovil() {
    return navigator.serviceWorker.ready.then(function(registration) {
        return messaging.getToken({
            vapidKey: 'BOCVLBQJNFPIfAPyKDQ3K6McfhP_Whelza8KBm8QxeMbp9NhfBdPwAEePkO0CqGn_4-EgNjibQbltCV68Ylnj-iE',
            serviceWorkerRegistration: registration
        });
    }).then(function(token) {
        if (!token) throw new Error('sin token');
        // Si este móvil ya estaba apuntado, no se guarda dos veces
        if (localStorage.getItem('bandaTokenAvisos') === token) return;
        return db.collection("tokens").add({ token: token, actualizadoEn: Date.now() }).then(function() {
            localStorage.setItem('bandaTokenAvisos', token);
        });
    }).then(marcarCampanaActiva);
}

if (messaging && 'serviceWorker' in navigator && 'PushManager' in window) {
    // Con la app abierta, el aviso también se muestra
    try {
        messaging.onMessage(function(payload) {
            var d = payload.data || {};
            navigator.serviceWorker.ready.then(function(registration) {
                registration.showNotification(d.title || 'Banda Jesús Nazareno', { body: d.body || '', icon: 'icono-192.png', tag: d.tag || 'agenda', renotify: true });
            });
        });
        // Si este móvil ya tenía los avisos activados, se comprueba que sigue apuntado
        if (localStorage.getItem('bandaTokenAvisos') && Notification.permission === 'granted') {
            apuntarMovil().catch(function(err) { console.log('No se han podido renovar los avisos:', err); });
        }
    } catch (err) {
        console.log('Avisos no disponibles:', err);
    }
}

function solicitarPermisoNotificaciones() {
    if (!messaging || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
            alert('Para recibir avisos en iPhone: abre esta página en Safari, pulsa Compartir y "Añadir a pantalla de inicio". Después entra desde ese icono y pulsa la campana.');
        } else {
            alert('Desde aquí no se pueden activar los avisos. Abre esta dirección en Google Chrome y pulsa allí la campana:\n\n' + location.origin + location.pathname);
        }
        return;
    }

    // El permiso se pide nada más pulsar: iPhone lo exige así
    Promise.resolve(Notification.requestPermission()).then(function(permiso) {
        if (permiso !== 'granted') throw new Error('permiso no concedido');
        return apuntarMovil();
    }).then(function() {
        alert('Este móvil ya está apuntado para recibir avisos.');
    }).catch(function(err) {
        console.error('Error al activar los avisos:', err);
        if (window.Notification && Notification.permission === 'denied') {
            alert('Los avisos están bloqueados. Actívalos en los ajustes del navegador para esta página.');
        } else {
            alert('No se han podido activar los avisos. Inténtalo más tarde.');
        }
    });
}
