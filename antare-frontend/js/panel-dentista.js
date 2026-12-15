/* ===== ANTARE · Panel del dentista =====
   Usa api-cliente.js. Pide GET /citas?fecha=HOY (la API ya filtra: el dentista solo recibe las suyas). */

// 1) Solo entra un dentista con sesión
const sesion = Sesion.usuario();
if (!Sesion.token() || !sesion || sesion.rol !== "DENTISTA") {
  Sesion.cerrar();
  window.location.href = "login.html";
}

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 2) Encabezado
const hoy = new Date();
const hoyISO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
const parte = hoy.getHours() < 12 ? "Buenos días" : hoy.getHours() < 19 ? "Buenas tardes" : "Buenas noches";
const nombre = sesion.correo.split("@")[0];
$("usuarioCorreo").textContent = sesion.correo;
$("saludo").textContent = `${parte}, Dr. ${nombre.charAt(0).toUpperCase() + nombre.slice(1)}`;
$("fecha").textContent = hoy.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// 3) Avisos breves
let temporizador;
function avisar(texto) {
  const t = $("toast");
  t.textContent = texto; t.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (t.hidden = true), 2600);
}

// 4) Agenda de hoy
function mostrarVacio(texto) { const v = $("vacio"); v.textContent = texto; v.hidden = false; }

async function cargarAgenda() {
  $("vacio").hidden = true;
  try {
    const r = await api("GET", `/citas?fecha=${hoyISO}&limite=50`);
    const citas = (r.datos || []).sort((a, b) => a.horaCita.localeCompare(b.horaCita));

    $("totHoy").textContent = citas.length;
    $("totPorAtender").textContent = citas.filter((c) => c.estado === "PENDIENTE" || c.estado === "CONFIRMADA").length;
    $("totAtendidas").textContent = citas.filter((c) => c.estado === "ATENDIDA").length;

    $("listaCitas").innerHTML = citas.map((c) => `
      <li class="cita">
        <span class="cita__hora">${esc(c.horaCita)}</span>
        <div><p class="cita__paciente">${esc(c.paciente)}</p><p class="cita__motivo">${esc(c.motivo || "Sin motivo registrado")}</p></div>
        <span class="estado ${esc(c.estado)}">${esc(c.estado.charAt(0) + c.estado.slice(1).toLowerCase())}</span>
        ${c.estado === "PENDIENTE" || c.estado === "CONFIRMADA"
          ? `<button class="btn-atender" data-id="${esc(c.idCita)}">Marcar atendida</button>` : "<span></span>"}
      </li>`).join("");

    if (!citas.length) mostrarVacio("No tienes citas programadas para hoy.");
  } catch (e) {
    $("listaCitas").innerHTML = "";
    mostrarVacio(e.estado === 404
      ? "La agenda estará disponible cuando se active el módulo de citas en la API."
      : e.message);
  }
}

$("listaCitas").addEventListener("click", async (ev) => {
  const b = ev.target.closest(".btn-atender");
  if (!b) return;
  b.disabled = true;
  try {
    await api("PATCH", `/citas/${b.dataset.id}/estado`, { estado: "ATENDIDA" });
    avisar("Cita marcada como atendida.");
    cargarAgenda();
  } catch (e) { avisar(e.message); b.disabled = false; }
});

// 5) Menú y sesión
document.querySelectorAll("[data-pronto]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); avisar("Esta sección estará disponible muy pronto."); }));
$("btnSalir").addEventListener("click", cerrarSesion);

cargarAgenda();

