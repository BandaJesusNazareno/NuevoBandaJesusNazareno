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
const eventosRef = db.collection("eventos");

var esAdmin = localStorage.getItem("bandaAdmin") === "true";
var idEventoEditando = null;
var eventosMap = {};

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
    document.getElementById("modalProximamente").style.display = "flex";
    document.body.style.overflow = 'hidden';
}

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
        var savedPass = localStorage.getItem("bandaPassword");
        var inputClave = document.getElementById("inputClave");
        var chkRecordar = document.getElementById("recordarClave");
        
        if (savedPass) {
            inputClave.value = savedPass;
            if (chkRecordar) chkRecordar.checked = true;
        } else {
            inputClave.value = "";
            if (chkRecordar) chkRecordar.checked = false;
        }

        document.getElementById("modalClave").style.display = "flex";
        document.body.style.overflow = 'hidden';
    }
}

function cerrarModal(idModal) {
    document.getElementById(idModal).style.display = "none";
    if (document.querySelectorAll('.modal[style*="flex"]').length === 0) {
        document.body.style.overflow = 'auto';
    }
}

function cerrarModalAsistencia() {
    document.getElementById('modalAsistencia').style.display = 'none';
    document.body.style.overflow = 'auto';
    window.scrollTo(0, 0);
}

function validarClave() {
    var claveIngresada = document.getElementById("inputClave").value;
    var chkRecordar = document.getElementById("recordarClave");

    if (claveIngresada === "nazareno2012") {  
        esAdmin = true;
        localStorage.setItem("bandaAdmin", "true");
        
        if (chkRecordar && chkRecordar.checked) {
            localStorage.setItem("bandaPassword", "nazareno2012");
        } else {
            localStorage.removeItem("bandaPassword");
        }

        document.getElementById("inputClave").value = "";
        cerrarModal("modalClave");
        crearBotonFlotante();
        escucharEventos();
        actualizarVisibilidadAdmin();

        if (document.getElementById("modalAsistencia").style.display === "block") {
            cargarComponentesYAsistencia();
        }
    } else {
        alert("Contraseña incorrecta");
    }
}

function cerrarSesionAdmin() {
    esAdmin = false;
    localStorage.removeItem("bandaAdmin");
    cerrarModal('modalMenuAdmin');
    
    var btnFlotante = document.getElementById("btnFlotanteAgregar");
    if (btnFlotante) btnFlotante.remove();

    actualizarVisibilidadAdmin();

    escucharEventos();
}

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
        document.getElementById("panelAdmin").style.display = "flex";
        document.body.style.overflow = 'hidden';
    } else {
        pedirClave();
    }
}

function escucharEventos() {
    eventosRef.onSnapshot(function(snapshot) {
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
            if (evento.tipo && evento.tipo.toLowerCase() === "ensayo" && evento.fecha && evento.hora) {
                var fechaHoraEventoStr = evento.fecha + 'T' + evento.hora + ':00';
                var fechaHoraEvento = new Date(fechaHoraEventoStr);
                var tiempoLimite = new Date(fechaHoraEvento.getTime() + 5400000);
                var ahora = new Date();

                if (ahora > tiempoLimite) {
                    return;
                }
            }

            var tarjeta = document.createElement("div");
            tarjeta.className = "tarjeta-evento";
            var fechaFormateada = formatearFecha(evento.fecha);
            var nombreDia = obtenerNombreDia(evento.fecha);
            var spanDia = nombreDia ? ' <span style="color: #D4AF37; font-weight: 600; text-transform: capitalize;">(' + nombreDia + ')</span>' : '';
            var claseTipo = normalizarClaseTipo(evento.tipo);

            var htmlTarjeta = '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">' +
                '<span class="badge ' + claseTipo + '">' + (evento.tipo || 'Evento') + '</span>' +
                '<div style="display: flex; align-items: center; gap: 8px;">' +
                '<span style="color: #D4AF37; font-weight: 700; font-size: 0.95rem;">' + (evento.hora || '') + '</span>';

            if (esAdmin) {
                htmlTarjeta += '<button type="button" class="btn-accion-acto" onclick="cargarEdicionEvento(\'' + evento.id + '\')" title="Editar acto">✏️</button>' +
                               '<button type="button" class="btn-accion-acto btn-eliminar-acto" onclick="borrarEvento(\'' + evento.id + '\')" title="Eliminar acto">✕</button>';
            }

            htmlTarjeta += '</div></div>' +
                '<h3 style="color: #ffffff; font-size: 1.25rem; margin-bottom: 10px; font-weight: 600;">' + (evento.titulo || '') + '</h3>' +
                '<p style="margin: 4px 0; color: #cbd5e1; font-size: 0.9rem;">📅 <strong style="color: #D4AF37;">Fecha:</strong> ' + fechaFormateada + spanDia + '</p>' +
                '<p style="margin: 4px 0; color: #cbd5e1; font-size: 0.9rem;">📍 <strong style="color: #D4AF37;">Lugar:</strong> ' + (evento.lugar || '') + '</p>';

            if (evento.detalles) {
                htmlTarjeta += '<p style="margin: 4px 0; color: #cbd5e1; font-size: 0.9rem;">📝 ' + evento.detalles + '</p>';
            }

            tarjeta.innerHTML = htmlTarjeta;
            lista.appendChild(tarjeta);
        });
    });
}

escucharEventos();

if (esAdmin) {
    crearBotonFlotante();
    document.addEventListener("DOMContentLoaded", function() {
        actualizarVisibilidadAdmin();
    });
}

function cargarEdicionEvento(id) {
    if (!esAdmin) return;
    var evento = eventosMap[id];
    if (!evento) return;

    idEventoEditando = id;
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
    var hoy = new Date().toISOString().split('T')[0];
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
                '<span class="badge ' + tipoClase + '">' + tipo + '</span>' +
                '<span style="color: #fff; font-size: 0.9rem; font-weight: 600;">' + titulo + '</span>' +
            '</div>' +
            '<span style="color: var(--color-secundario); font-size: 0.85rem; font-weight: 700;">' + hora + '</span>' +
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
    toast.innerHTML = '⭐ <strong>' + nombreMusico + '</strong> es Músico de Honor';
    toast.classList.add('mostrar');
    
    if (window.timerToast) clearTimeout(window.timerToast);
    window.timerToast = setTimeout(function() {
        toast.classList.remove('mostrar');
    }, 2000); // Desaparece a los 2 segundos
}

// NUEVA FUNCIÓN: Filtrar músicos en tiempo real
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

// FUNCIÓN: Marcar o desmarcar Músico de Honor de forma permanente en Firestore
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

function cargarComponentesYAsistencia() {
    var fechaSeleccionada = document.getElementById('fechaAsistencia').value;
    if (!fechaSeleccionada) return;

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

                    // Verificamos si es músico de honor
                    var esHonor = comp.esHonor === true;
                    var estiloNombre = esHonor ? 'color: #D4AF37; font-weight: 600;' : 'color: #fff; font-weight: 500;';
                    
                    // Estrella interactiva junto al nombre que muestra el mensaje flotante al pulsarla si es honor
                    var iconoHonor = esHonor ? ' <span class="estrella-nombre" onclick="mostrarToastHonor(\'' + comp.nombre.replace(/'/g, "\\'") + '\')" title="Pulsa para ver reconocimiento">⭐</span>' : '';

                    var htmlItem = '<div class="item-componente" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 6px; border-bottom: 1px solid rgba(255,255,255,0.08);">' +
                        '<div style="display: flex; flex-direction: column; gap: 6px; flex: 1; padding-right: 8px;">' +
                            '<div style="display: flex; align-items: center; flex-wrap: wrap; gap: 4px;">' +
                                '<span style="' + estiloNombre + ' font-size: 0.95rem;">' + comp.nombre + iconoHonor + '</span>' +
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
    ref.get().then(function(doc) {
        var currentRegistros = doc.exists ? doc.data().registros || {} : {};
        currentRegistros[idComp] = estado;

        ref.set({ fecha: fechaSeleccionada, registros: currentRegistros }).then(function() {
            cargarComponentesYAsistencia();
        });
    }).catch(function(error) {
        console.error("Error al actualizar asistencia:", error);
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

function iniciarVigilanteDeDia() {
    setInterval(function() {
        var modalAsistencia = document.getElementById('modalAsistencia');
        if (modalAsistencia && modalAsistencia.style.display === 'block') {
            var hoy = new Date().toISOString().split('T')[0];
            var inputFecha = document.getElementById('fechaAsistencia');
            
            if (inputFecha && inputFecha.value !== hoy) {
                inputFecha.value = hoy;
                cargarComponentesYAsistencia();
            }
        }
    }, 60000); 
}

iniciarVigilanteDeDia();


// --- CÓDIGO DE NOTIFICACIONES PUSH (FCM) CON ESPERA DE SERVICE WORKER READY ---

const messaging = firebase.messaging();

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('firebase-messaging-sw.js')
        .then(function(registration) {
            console.log('Service Worker registrado con éxito:', registration.scope);
            messaging.useServiceWorker(registration);
        })
        .catch(function(err) {
            console.log('Falló el registro del Service Worker:', err);
        });
}

function solicitarPermisoNotificaciones() {
    alert("1. Botón pulsado correctamente"); // Chivato 1

    if (typeof firebase === 'undefined' || !firebase.messaging) {
        alert("Error: Firebase Messaging no está disponible.");
        return;
    }

    // Esperamos a que el Service Worker esté completamente listo y activo en el contenedor
    navigator.serviceWorker.ready.then(function(registration) {
        messaging.getToken({ 
            vapidKey: 'BOCVLBQJNFPIfAPyKDQ3K6McfhP_Whelza8KBm8QxeMbp9NhfBdPwAEePkO0CqGn_4-EgNjibQbltCV68Ylnj-iE',
            serviceWorkerRegistration: registration
        }).then(function(currentToken) {
            if (currentToken) {
                alert("3. Token obtenido con éxito"); // Chivato 3
                db.collection("tokens").add({
                    token: currentToken,
                    actualizadoEn: Date.now()
                }).then(function() {
                    alert('¡Notificaciones activadas y token guardado en Firebase!');
                    var btnNotif = document.getElementById('btnNotificaciones');
                    if (btnNotif) {
                        btnNotif.style.color = '#22c55e'; // Pone la campana en verde brillante
                        btnNotif.title = 'Avisos Activos';
                    }
                });
            } else {
                alert('No se pudo obtener el token de registro.');
            }
        }).catch(function(err) {
            alert('Error al recuperar el token: ' + err.message);
        });
    }).catch(function(err) {
        alert('Error: El Service Worker no está listo: ' + err.message);
    });
}

