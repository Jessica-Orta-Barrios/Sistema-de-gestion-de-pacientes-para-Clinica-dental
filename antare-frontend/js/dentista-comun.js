/* Código común de las pantallas del dentista: sesión, avisos, menú y salida */
const sesion = Sesion.usuario();
if (!Sesion.token() || !sesion || sesion.rol !== "DENTISTA") {
  Sesion.cerrar();
  window.location.href = "login.html";
}
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let _temp;
function avisar(texto) {
  const t = $("toast");
  t.textContent = texto; t.hidden = false;
  clearTimeout(_temp);
  _temp = setTimeout(() => (t.hidden = true), 2600);
}
$("usuarioCorreo").textContent = sesion.correo;
document.querySelectorAll("[data-pronto]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); avisar("Esta sección estará disponible muy pronto."); }));
$("btnSalir").addEventListener("click", cerrarSesion);
