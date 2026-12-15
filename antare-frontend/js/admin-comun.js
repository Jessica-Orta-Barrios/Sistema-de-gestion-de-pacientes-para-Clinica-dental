/* Código común del panel de administrador: sesión, menú único, avisos y salida.
   Para activar una pantalla nueva, cambia su 'true/false' en MODULOS. */
const sesion = Sesion.usuario();
if (!Sesion.token() || !sesion || sesion.rol !== "ADMINISTRADOR") {
  Sesion.cerrar();
  window.location.href = "login.html";
}

const MODULOS = [
  ["Inicio", "panel-admin.html", true],
  ["Citas", "citas-admin.html", true],
  ["Pacientes", "pacientes-admin.html", true],
  ["Tratamientos", "tratamientos-admin.html", true],
  ["Pagos", "pagos-admin.html", true],
  ["Historial clínico", "historial-admin.html", true],
  ["Dentistas", "dentistas-admin.html", true],
  ["Recepcionistas", "recepcionistas-admin.html", true],
  ["Usuarios", "usuarios-admin.html", true],
  ["Reportes", "reportes-admin.html", true],
];

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const mayus = (t) => t.charAt(0) + t.slice(1).toLowerCase();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
let _temp;
function avisar(texto) {
  const t = $("toast");
  t.textContent = texto; t.hidden = false;
  clearTimeout(_temp);
  _temp = setTimeout(() => (t.hidden = true), 2600);
}

const actual = location.pathname.split("/").pop() || "panel-admin.html";
$("lateral").innerHTML = `
  <div class="marca">
    <img src="img/logo.png" alt="Logo de ANTARE">
    <strong>ANTARE</strong>
    <small>Odontología integral y ortodoncia</small>
  </div>
  <nav class="menu menu--admin" aria-label="Menú principal">
    ${MODULOS.map(([nombre, href, listo]) => listo
      ? `<a href="${href}" ${href === actual ? 'class="activo" aria-current="page"' : ""}>${nombre}</a>`
      : `<a href="#" class="pronto" data-pronto>${nombre}</a>`).join("")}
  </nav>
  <div class="sesion">
    <p class="sesion__rol">Administrador</p>
    <p class="sesion__correo">${esc(sesion.correo)}</p>
    <button type="button" id="btnSalir">Cerrar sesión</button>
  </div>`;
document.querySelectorAll("[data-pronto]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); avisar("Esta sección estará disponible muy pronto."); }));
$("btnSalir").addEventListener("click", cerrarSesion);

