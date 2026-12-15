/* Tratamientos del dentista: catálogo (GET /tratamientos) y asignación a citas (/citas/:id/tratamientos) */
const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
let catalogo = [];

function pintarCatalogo() {
  const q = $("buscar").value.trim().toLowerCase();
  const l = catalogo.filter((t) => (t.tipoTratamiento + " " + (t.descripcion || "")).toLowerCase().includes(q));
  $("catalogo").innerHTML = l.map((t) => `<li class="item">
      <div><p class="item__tipo">${esc(t.tipoTratamiento)}</p><p class="item__desc">${esc(t.descripcion || "")}${t.caso ? " · " + esc(t.caso) : ""}</p></div>
      <span class="item__costo">${dinero(t.costo)}</span><span></span></li>`).join("");
  $("vacioCat").hidden = l.length > 0;
}

async function cargarAsignados() {
  const id = $("selCita").value;
  $("detalleCita").hidden = !id;
  if (!id) return;
  try {
    const r = await api("GET", `/citas/${id}/tratamientos`);
    $("listaAsignados").innerHTML = r.tratamientos.map((t) => `<li class="item">
        <div><p class="item__tipo">${esc(t.tipoTratamiento)}</p><p class="item__desc">${esc(t.descripcion || "")}</p></div>
        <span class="item__costo">${dinero(t.costoAplicado)}</span>
        <button class="btn-cancelar" data-quitar="${esc(t.idTratamiento)}">Quitar</button></li>`).join("");
    $("sinAsignados").hidden = r.tratamientos.length > 0;
    $("totalCita").textContent = dinero(r.total);
  } catch (e) { avisar(e.message); }
}

async function iniciar() {
  try {
    const [t, c] = await Promise.all([api("GET", "/tratamientos"), api("GET", "/citas?limite=100")]);
    catalogo = t.datos;
    pintarCatalogo();
    $("selTrat").innerHTML = catalogo.map((x) => `<option value="${esc(x.id)}">${esc(x.tipoTratamiento)} (${dinero(x.costo)})</option>`).join("");
    const citas = c.datos.filter((x) => x.estado !== "CANCELADA");
    $("selCita").innerHTML = `<option value="">Elige una cita…</option>` + citas.map((x) => {
      const d = new Date(x.fechaCita + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" });
      return `<option value="${esc(x.idCita)}">${esc(d)} · ${esc(x.horaCita)} · ${esc(x.paciente)}</option>`;
    }).join("");
  } catch (e) { avisar(e.message); }
}

$("buscar").addEventListener("input", pintarCatalogo);
$("selCita").addEventListener("change", cargarAsignados);
$("formAsignar").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const cuerpo = { idTratamiento: Number($("selTrat").value) };
  if ($("inCosto").value !== "") cuerpo.costoAplicado = Number($("inCosto").value);
  try {
    await api("POST", `/citas/${$("selCita").value}/tratamientos`, cuerpo);
    $("inCosto").value = ""; avisar("Tratamiento asignado."); cargarAsignados();
  } catch (e) { avisar(e.detalles && e.detalles.length ? e.detalles.join(" · ") : e.message); }
});
$("listaAsignados").addEventListener("click", async (ev) => {
  const b = ev.target.closest("[data-quitar]");
  if (!b || !confirm("¿Quitar este tratamiento de la cita?")) return;
  try {
    await api("DELETE", `/citas/${$("selCita").value}/tratamientos/${b.dataset.quitar}`);
    avisar("Tratamiento quitado."); cargarAsignados();
  } catch (e) { avisar(e.message); }
});

iniciar();
