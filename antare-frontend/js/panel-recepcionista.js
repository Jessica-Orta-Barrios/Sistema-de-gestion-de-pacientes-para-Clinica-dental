/* ===== ANTARE · Panel de recepción =====
   Usa api-cliente.js (api(metodo, ruta, cuerpo), Sesion, cerrarSesion).
   Permisos según el SQL (ROL_ANTARE_RECEPCION):
   - PACIENTE: ver, crear, editar        - CITA: ver, crear, editar (cancelar = cambiar ESTADO)
   - PAGO: ver y registrar               - DENTISTA / TRATAMIENTO: solo consultar */

// 1) Solo entra una recepcionista con sesión
const sesion = Sesion.usuario();
if (!Sesion.token() || !sesion || sesion.rol !== "RECEPCIONISTA") {
  Sesion.cerrar();
  window.location.href = "login.html";
}

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cap = (t) => t.charAt(0) + t.slice(1).toLowerCase();
const pesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const aISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// 2) Encabezado
const hoy = new Date();
const hoyISO = aISO(hoy);
const parte = hoy.getHours() < 12 ? "Buenos días" : hoy.getHours() < 19 ? "Buenas tardes" : "Buenas noches";
const alias = sesion.correo.split("@")[0];
const nombre = sesion.nombre || alias.charAt(0).toUpperCase() + alias.slice(1);
$("usuarioCorreo").textContent = sesion.correo;
$("saludo").textContent = `${parte}, ${nombre}`;
$("fecha").textContent = hoy.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// 3) Avisos y utilidades
let temporizador;
function avisar(texto) {
  const t = $("toast");
  t.textContent = texto; t.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (t.hidden = true), 2600);
}
function mostrarVacio(id, texto) { const v = $(id); v.textContent = texto; v.hidden = false; }
function ocultarVacio(id) { $(id).hidden = true; }
function errorAmable(e, modulo) {
  return e.estado === 404 ? `${modulo} estará disponible cuando se active en la API.` : e.message;
}

// 4) Navegación entre vistas
let vistaActual = "inicio";
const cargadores = { inicio: cargarInicio, citas: cargarCitas, pacientes: cargarPacientes, pagos: cargarPagos };

function mostrarVista(v) {
  vistaActual = v;
  document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== `vista-${v}`));
  document.querySelectorAll(".menu a[data-vista]").forEach((a) => {
    const activo = a.dataset.vista === v;
    a.classList.toggle("activo", activo);
    if (activo) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  cargadores[v]();
}
document.querySelectorAll(".menu a[data-vista]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); mostrarVista(a.dataset.vista); }));

// 5) Citas (listado reutilizado en Inicio y en Citas)
const citasPorId = new Map();
let citasHoy = [];

function filaCita(c) {
  citasPorId.set(String(c.idCita), c);
  const abierta = c.estado === "PENDIENTE" || c.estado === "CONFIRMADA";
  const id = esc(c.idCita);
  return `
    <li class="cita">
      <span class="cita__hora">${esc(c.horaCita)}</span>
      <div>
        <p class="cita__paciente">${esc(c.paciente)}</p>
        <p class="cita__motivo">${c.dentista ? esc(c.dentista) + " · " : ""}${esc(c.motivo || "Sin motivo registrado")}</p>
      </div>
      <span class="estado ${esc(c.estado)}">${esc(cap(c.estado))}</span>
      <div class="acciones">
        ${c.estado === "PENDIENTE" ? `<button type="button" class="btn-atender" data-accion="confirmar" data-id="${id}">Confirmar</button>` : ""}
        ${c.estado !== "CANCELADA" ? `<button type="button" class="btn-suave" data-accion="cobrar" data-id="${id}">Cobrar</button>` : ""}
        ${abierta ? `<button type="button" class="btn-suave" data-accion="cancelar" data-id="${id}">Cancelar</button>` : ""}
      </div>
    </li>`;
}

const porHora = (a, b) => a.horaCita.localeCompare(b.horaCita);

async function cargarInicio() {
  ocultarVacio("vacioInicio");
  try {
    const r = await api("GET", `/citas?fecha=${hoyISO}&limite=50`);
    citasHoy = (r.datos || []).sort(porHora);
    $("totHoy").textContent = citasHoy.filter((c) => c.estado !== "CANCELADA").length;
    $("totPorConfirmar").textContent = citasHoy.filter((c) => c.estado === "PENDIENTE").length;
    $("listaInicio").innerHTML = citasHoy.map(filaCita).join("");
    if (!citasHoy.length) mostrarVacio("vacioInicio", "No hay citas programadas para hoy.");
  } catch (e) {
    $("listaInicio").innerHTML = "";
    mostrarVacio("vacioInicio", errorAmable(e, "La agenda"));
  }
  try {
    const p = await api("GET", `/pagos?fecha=${hoyISO}&limite=100`);
    const total = (p.datos || []).reduce((s, x) => s + Number(x.cantidad || 0), 0);
    $("totCobrado").textContent = pesos.format(total);
  } catch { $("totCobrado").textContent = pesos.format(0); }
}

async function cargarCitas() {
  ocultarVacio("vacioCitas");
  const fecha = $("filtroFecha").value || hoyISO;
  $("filtroFecha").value = fecha;
  try {
    const r = await api("GET", `/citas?fecha=${fecha}&limite=100`);
    const citas = (r.datos || []).sort(porHora);
    $("listaCitas").innerHTML = citas.map(filaCita).join("");
    if (!citas.length) mostrarVacio("vacioCitas", "No hay citas para esta fecha. Usa “Nueva cita” para agendar una.");
  } catch (e) {
    $("listaCitas").innerHTML = "";
    mostrarVacio("vacioCitas", errorAmable(e, "El módulo de citas"));
  }
}
$("filtroFecha").addEventListener("change", cargarCitas);

// Acciones sobre una cita (la recepcionista confirma o cancela; el dentista marca "atendida")
async function cambiarEstado(id, estado, mensaje) {
  try {
    await api("PATCH", `/citas/${id}/estado`, { estado });
    avisar(mensaje);
    cargadores[vistaActual]();
  } catch (e) { avisar(e.message); }
}

document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-accion]");
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.accion === "confirmar") cambiarEstado(id, "CONFIRMADA", "Cita confirmada.");
  if (b.dataset.accion === "cancelar" && confirm("¿Cancelar esta cita?")) cambiarEstado(id, "CANCELADA", "Cita cancelada.");
  if (b.dataset.accion === "cobrar") abrirPago(id);
});

// 6) Ventanas (dialog)
function abrir(dlg) { dlg.showModal(); }
document.querySelectorAll("dialog [data-cerrar]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
function mostrarError(id, texto) { const p = $(id); p.textContent = texto; p.hidden = !texto; }

// ---- Nueva cita
const HORAS = [];
for (let h = 8; h <= 19; h++) for (const m of ["00", "30"]) if (!(h === 19 && m === "30")) HORAS.push(`${String(h).padStart(2, "0")}:${m}`);
$("citaHora").innerHTML = HORAS.map((h) => `<option value="${h}">${h}</option>`).join("");
$("citaFecha").min = hoyISO;

const nombreCompletoPaciente = (p) => [p.nombre, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");
const nombreCompletoDentista = (d) => [d.nombre, d.apellidoPaterno, d.apellidoMaterno].filter(Boolean).join(" ");

async function abrirCita() {
  mostrarError("errCita", "");
  $("formCita").reset();
  $("citaFecha").value = vistaActual === "citas" && $("filtroFecha").value >= hoyISO ? $("filtroFecha").value : hoyISO;
  try {
    const [pac, den] = await Promise.all([api("GET", "/pacientes?limite=200"), api("GET", "/dentistas")]);
    $("citaPaciente").innerHTML = `<option value="">Elige un paciente</option>` +
      (pac.datos || []).map((p) => `<option value="${esc(p.id)}">${esc(nombreCompletoPaciente(p))}</option>`).join("");
    $("citaDentista").innerHTML = `<option value="">Elige un dentista</option>` +
      (den.datos || []).map((d) => `<option value="${esc(d.cedula)}">${esc(nombreCompletoDentista(d))}${d.especialidad ? " · " + esc(d.especialidad) : ""}</option>`).join("");
    abrir($("dlgCita"));
  } catch (e) { avisar(errorAmable(e, "Esta sección")); }
}
document.querySelectorAll("[data-nueva-cita]").forEach((b) => b.addEventListener("click", abrirCita));

$("formCita").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  mostrarError("errCita", "");
  if (!$("citaPaciente").value || !$("citaDentista").value) return mostrarError("errCita", "Elige el paciente y el dentista.");
  if ($("citaFecha").value < hoyISO) return mostrarError("errCita", "No se pueden registrar citas en fechas pasadas.");
  try {
    await api("POST", "/citas", {
      fechaCita: $("citaFecha").value,
      horaCita: $("citaHora").value,
      motivo: $("citaMotivo").value.trim() || null,
      idPaciente: Number($("citaPaciente").value),
      cedulaDentista: $("citaDentista").value
    });
    $("dlgCita").close();
    avisar("Cita registrada.");
    cargadores[vistaActual]();
  } catch (e) {
    mostrarError("errCita", e.estado === 409 ? "Ese dentista ya tiene una cita a esa hora. Elige otra hora." : e.message);
  }
});

// 7) Pacientes
let temporizadorBusqueda;
let editandoId = null;
const pacientesPorId = new Map();

async function cargarPacientes() {
  ocultarVacio("vacioPacientes");
  const q = $("buscaPaciente").value.trim();
  try {
    const r = await api("GET", `/pacientes?limite=100${q ? "&buscar=" + encodeURIComponent(q) : ""}`);
    const lista = r.datos || [];
    lista.forEach((p) => pacientesPorId.set(String(p.id), p));
    $("cuerpoPacientes").innerHTML = lista.map((p) => `
      <tr>
        <td class="nombre">${esc(nombreCompletoPaciente(p))}</td>
        <td>${esc(p.edad ?? "")}</td>
        <td>${esc(p.telefono)}</td>
        <td>${esc(p.correo || "—")}</td>
        <td class="der"><button type="button" class="btn-suave" data-editar="${esc(p.id)}">Editar</button></td>
      </tr>`).join("");
    if (!lista.length) mostrarVacio("vacioPacientes", q ? "No encontramos pacientes con esa búsqueda." : "Todavía no hay pacientes registrados.");
  } catch (e) {
    $("cuerpoPacientes").innerHTML = "";
    mostrarVacio("vacioPacientes", errorAmable(e, "El módulo de pacientes"));
  }
}
$("buscaPaciente").addEventListener("input", () => { clearTimeout(temporizadorBusqueda); temporizadorBusqueda = setTimeout(cargarPacientes, 300); });

function edadDesde(fechaISO) {
  const n = new Date(fechaISO + "T00:00:00");
  let e = hoy.getFullYear() - n.getFullYear();
  if (hoy < new Date(hoy.getFullYear(), n.getMonth(), n.getDate())) e--;
  return e;
}
$("pNacimiento").max = hoyISO;
$("pNacimiento").addEventListener("change", () => {
  if ($("pNacimiento").value) { const e = edadDesde($("pNacimiento").value); if (e >= 1) $("pEdad").value = e; }
});

function abrirPaciente(p) {
  editandoId = p ? String(p.id) : null;
  $("tPaciente").textContent = p ? "Editar paciente" : "Nuevo paciente";
  mostrarError("errPaciente", "");
  $("formPaciente").reset();
  if (p) {
    $("pNombre").value = p.nombre || ""; $("pApellidoP").value = p.apellidoPaterno || ""; $("pApellidoM").value = p.apellidoMaterno || "";
    $("pNacimiento").value = (p.fechaNacimiento || "").slice(0, 10); $("pEdad").value = p.edad ?? "";
    $("pTelefono").value = p.telefono || ""; $("pCorreo").value = p.correo || "";
  }
  abrir($("dlgPaciente"));
}
$("btnNuevoPaciente").addEventListener("click", () => abrirPaciente(null));
$("cuerpoPacientes").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-editar]");
  if (b) abrirPaciente(pacientesPorId.get(b.dataset.editar));
});

$("formPaciente").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  mostrarError("errPaciente", "");
  const edad = Number($("pEdad").value);
  if (!$("pNombre").value.trim()) return mostrarError("errPaciente", "Escribe el nombre del paciente.");
  if (!$("pTelefono").value.trim()) return mostrarError("errPaciente", "El teléfono es obligatorio.");
  if (!(edad >= 1 && edad <= 120)) return mostrarError("errPaciente", "La edad debe estar entre 1 y 120 años.");
  const cuerpo = {
    nombre: $("pNombre").value.trim(),
    apellidoPaterno: $("pApellidoP").value.trim() || null,
    apellidoMaterno: $("pApellidoM").value.trim() || null,
    edad,
    telefono: $("pTelefono").value.trim(),
    correo: $("pCorreo").value.trim() || null,
    fechaNacimiento: $("pNacimiento").value || null
  };
  try {
    if (editandoId) await api("PUT", `/pacientes/${editandoId}`, cuerpo);
    else await api("POST", "/pacientes", cuerpo);
    $("dlgPaciente").close();
    avisar(editandoId ? "Datos del paciente actualizados." : "Paciente registrado.");
    cargarPacientes();
  } catch (e) {
    mostrarError("errPaciente", e.estado === 409 ? "Ya existe un paciente con ese correo electrónico." : e.message);
  }
});

// 8) Pagos
$("filtroPagos").value = hoyISO;
$("filtroPagos").addEventListener("change", cargarPagos);

async function cargarPagos() {
  ocultarVacio("vacioPagos");
  const fecha = $("filtroPagos").value || hoyISO;
  try {
    const r = await api("GET", `/pagos?fecha=${fecha}&limite=100`);
    const lista = r.datos || [];
    const total = lista.reduce((s, p) => s + Number(p.cantidad || 0), 0);
    $("totalPagos").textContent = lista.length ? `Total del día: ${pesos.format(total)}` : "";
    $("cuerpoPagos").innerHTML = lista.map((p) => `
      <tr>
        <td>${esc(p.concepto || "—")}</td>
        <td>${esc(p.paciente || "—")}</td>
        <td>${esc(p.metodoPago)}</td>
        <td class="monto">${pesos.format(Number(p.cantidad))}</td>
      </tr>`).join("");
    if (!lista.length) mostrarVacio("vacioPagos", "No hay pagos registrados en esta fecha.");
  } catch (e) {
    $("cuerpoPagos").innerHTML = ""; $("totalPagos").textContent = "";
    mostrarVacio("vacioPagos", errorAmable(e, "El módulo de pagos"));
  }
}

async function abrirPago(idCita) {
  mostrarError("errPago", "");
  $("formPago").reset();
  // Citas de hoy (sin canceladas) y, si hace falta, la cita desde la que se pulsó "Cobrar"
  if (!citasHoy.length) {
    try { citasHoy = ((await api("GET", `/citas?fecha=${hoyISO}&limite=50`)).datos || []).sort(porHora); } catch { /* se muestra lo que haya */ }
  }
  const opciones = new Map();
  citasHoy.filter((c) => c.estado !== "CANCELADA").forEach((c) => opciones.set(String(c.idCita), c));
  if (idCita && citasPorId.has(String(idCita))) opciones.set(String(idCita), citasPorId.get(String(idCita)));
  if (!opciones.size) return avisar("No hay citas disponibles para cobrar hoy.");
  $("pagoCita").innerHTML = [...opciones.values()].map((c) =>
    `<option value="${esc(c.idCita)}">${esc(c.horaCita)} · ${esc(c.paciente)}</option>`).join("");
  if (idCita) $("pagoCita").value = String(idCita);
  actualizarConcepto();
  abrir($("dlgPago"));
}
function actualizarConcepto() {
  const c = citasPorId.get($("pagoCita").value);
  $("pagoConcepto").value = c && c.motivo ? `Pago de ${c.motivo.toLowerCase()}`.slice(0, 100) : "";
}
$("pagoCita").addEventListener("change", actualizarConcepto);
$("btnNuevoPago").addEventListener("click", () => abrirPago(null));

$("formPago").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  mostrarError("errPago", "");
  const cantidad = Number($("pagoCantidad").value);
  if (!$("pagoCita").value) return mostrarError("errPago", "Elige la cita que se está cobrando.");
  if (!(cantidad > 0)) return mostrarError("errPago", "La cantidad debe ser mayor a cero.");
  try {
    await api("POST", "/pagos", {
      idCita: Number($("pagoCita").value),
      metodoPago: $("pagoMetodo").value,
      cantidad,
      concepto: $("pagoConcepto").value.trim() || null
    });
    $("dlgPago").close();
    avisar("Pago registrado.");
    cargadores[vistaActual]();
  } catch (e) { mostrarError("errPago", e.message); }
});

// 9) Sesión
$("btnSalir").addEventListener("click", cerrarSesion);

cargarInicio();
