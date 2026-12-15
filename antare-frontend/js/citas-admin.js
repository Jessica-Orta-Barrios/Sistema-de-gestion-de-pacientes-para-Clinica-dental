/* Citas (administrador).
   Rutas: GET/POST /citas, PUT /citas/:id, PATCH /citas/:id/estado, DELETE /citas/:id,
          GET /citas/:id, POST/DELETE /citas/:id/tratamientos[/:idTratamiento]
   Tablas Oracle: CITA, CITA_TRATAMIENTO, PAGO (con PACIENTE, DENTISTA, RECEPCIONISTA, TRATAMIENTO) */
const LIMITE = 10;
let pagina = 1, editandoId = null, detalleId = null;
let dentistas = null, recepcionistas = null, catalogo = [];
const cache = new Map();
const dlgForm = $("dlgForm"), dlgDet = $("dlgDet"), form = $("form");

// Cambios de estado permitidos (los mismos que valida la API)
const SIGUIENTES = { PENDIENTE: ["CONFIRMADA", "ATENDIDA", "CANCELADA"], CONFIRMADA: ["ATENDIDA", "CANCELADA"], ATENDIDA: [], CANCELADA: [] };
const ACCION = { CONFIRMADA: ["Confirmar", "adm-btn--sec"], ATENDIDA: ["Atendida", "adm-btn--ok"], CANCELADA: ["Cancelar", "adm-btn--aviso"] };

const dia = (f) => f ? new Date(String(f).slice(0, 10) + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "\u2014";
const nombrePac = (p) => [p.nombre, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");

/* ---------- Catalogos para los desplegables ---------- */
async function pedirLista(ruta) {
  try {
    const r = await api("GET", ruta);
    return Array.isArray(r) ? r : (r.datos || r.tratamientos || []);
  } catch { return null; }                       // la ruta puede no existir todav\u00eda en la API
}
function llenar(sel, lista, valor, texto) {
  sel.innerHTML = `<option value="">Selecciona\u2026</option>` + lista.map((x) => `<option value="${esc(valor(x))}">${esc(texto(x))}</option>`).join("");
}
function conmutar(idSel, idTxt, lista, valor, texto) {   // si no hay lista, se usa un campo de texto
  const hay = Array.isArray(lista) && lista.length > 0;
  $(idSel).hidden = !hay; $(idTxt).hidden = hay;
  if (hay) llenar($(idSel), lista, valor, texto);
}
function asegurarOpcion(sel, valor, texto) {            // por si el valor no est\u00e1 en la lista cargada
  if (valor != null && ![...sel.options].some((o) => o.value === String(valor)))
    sel.insertAdjacentHTML("beforeend", `<option value="${esc(valor)}">${esc(texto || valor)}</option>`);
}
async function cargarCatalogos() {
  const pacientes = (await pedirLista("/pacientes?limite=100")) || [];
  dentistas = await pedirLista("/dentistas");
  recepcionistas = await pedirLista("/recepcionistas");
  catalogo = (await pedirLista("/tratamientos")) || [];
  llenar($("cPaciente"), pacientes, (p) => p.id, nombrePac);
  conmutar("cDentista", "cDentistaTxt", dentistas, (d) => d.cedula, (d) => `${[d.nombre, d.apellidoPaterno].filter(Boolean).join(" ")}${d.especialidad ? " \u00b7 " + d.especialidad : ""}`);
  conmutar("cRecep", "cRecepTxt", recepcionistas, (r) => r.id, (r) => [r.nombre, r.apellidoPaterno].filter(Boolean).join(" "));
  const faltan = [dentistas ? "" : "dentistas", recepcionistas ? "" : "recepcionistas"].filter(Boolean);
  $("notaCat").hidden = faltan.length === 0;
  $("notaCat").textContent = faltan.length ? `La API a\u00fan no ofrece la lista de ${faltan.join(" y ")}: escribe el dato a mano.` : "";
}

/* ---------- Lista ---------- */
function filtros() {
  const p = new URLSearchParams({ pagina, limite: LIMITE });
  if ($("fDesde").value) p.set("desde", $("fDesde").value);
  if ($("fHasta").value) p.set("hasta", $("fHasta").value);
  if ($("fEstado").value) p.set("estado", $("fEstado").value);
  return p.toString();
}
async function cargar() {
  try {
    const r = await api("GET", `/citas?${filtros()}`);
    cache.clear();
    r.datos.forEach((c) => cache.set(String(c.idCita), c));
    $("filas").innerHTML = r.datos.map((c) => {
      const sig = (SIGUIENTES[c.estado] || []).map((e) => `<button class="adm-btn ${ACCION[e][1]} adm-btn--mini" data-accion="estado" data-estado="${e}" data-id="${esc(c.idCita)}">${ACCION[e][0]}</button>`).join("");
      const editable = SIGUIENTES[c.estado] && SIGUIENTES[c.estado].length > 0;
      return `<tr>
        <td>${esc(dia(c.fechaCita))}</td><td>${esc(c.horaCita)}</td>
        <td><b>${esc(c.paciente)}</b><br><small>${esc(c.motivo || "")}</small></td>
        <td>${esc(c.dentista)}</td>
        <td><span class="estado ${esc(c.estado)}">${esc(mayus(c.estado))}</span></td>
        <td><div class="adm-acciones">
          <button class="adm-btn adm-btn--sec adm-btn--mini" data-accion="detalle" data-id="${esc(c.idCita)}">Detalle</button>
          ${editable ? `<button class="adm-btn adm-btn--sec adm-btn--mini" data-accion="editar" data-id="${esc(c.idCita)}">Reprogramar</button>` : ""}
          ${sig}
          <button class="adm-btn adm-btn--peligro adm-btn--mini" data-accion="eliminar" data-id="${esc(c.idCita)}">Eliminar</button>
        </div></td></tr>`;
    }).join("");
    $("sinFilas").hidden = r.datos.length > 0;
    const paginas = Math.max(1, Math.ceil(r.total / LIMITE));
    $("pagInfo").textContent = `P\u00e1gina ${pagina} de ${paginas} \u00b7 ${r.total} cita(s)`;
    $("ant").disabled = pagina <= 1;
    $("sig").disabled = pagina >= paginas;
  } catch (e) { avisar(e.message); }
}

["fDesde", "fHasta", "fEstado"].forEach((id) => $(id).addEventListener("change", () => { pagina = 1; cargar(); }));
$("btnLimpiar").addEventListener("click", () => { ["fDesde", "fHasta", "fEstado"].forEach((id) => ($(id).value = "")); pagina = 1; cargar(); });
$("ant").addEventListener("click", () => { pagina--; cargar(); });
$("sig").addEventListener("click", () => { pagina++; cargar(); });

$("filas").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-accion]");
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.accion === "detalle") verDetalle(id);
  if (b.dataset.accion === "editar") abrirForm(cache.get(id));
  if (b.dataset.accion === "estado") cambiarEstado(id, b.dataset.estado);
  if (b.dataset.accion === "eliminar") eliminar(id);
});

/* ---------- Cambiar estado / eliminar ---------- */
async function cambiarEstado(id, estado) {
  if (estado === "CANCELADA" && !confirm("\u00bfCancelar esta cita? Ya no podr\u00e1 modificarse.")) return;
  if (estado === "ATENDIDA" && !confirm("\u00bfMarcar la cita como atendida? Ya no podr\u00e1 modificarse.")) return;
  try { await api("PATCH", `/citas/${id}/estado`, { estado }); avisar("Estado actualizado."); cargar(); }
  catch (e) { avisar(e.message); }
}
async function eliminar(id) {
  if (!confirm("\u00bfEliminar esta cita? Lo habitual es cancelarla; eliminar no se puede deshacer.")) return;
  try {
    await api("DELETE", `/citas/${id}`);
    avisar("Cita eliminada.");
    if (cache.size === 1 && pagina > 1) pagina--;
    cargar();
  } catch (e) { avisar(e.estado === 409 ? "No se puede eliminar: tiene tratamientos o pagos. Mejor canc\u00e9lala." : e.message); }
}

/* ---------- Formulario ---------- */
function mostrarError(lista) {
  const e = $("formError"), l = lista.filter(Boolean);
  e.innerHTML = l.map(esc).join("<br>"); e.hidden = l.length === 0;
}
function abrirForm(c) {
  editandoId = c ? c.idCita : null;
  $("formTitulo").textContent = c ? "Reprogramar cita" : "Nueva cita";
  $("cFecha").value = c ? String(c.fechaCita).slice(0, 10) : "";
  $("cFecha").min = c ? "" : iso(new Date());
  $("cHora").value = c?.horaCita ?? "";
  asegurarOpcion($("cPaciente"), c?.idPaciente, c?.paciente);
  $("cPaciente").value = c?.idPaciente ?? "";
  if (!$("cDentista").hidden) { asegurarOpcion($("cDentista"), c?.cedulaDentista, c?.dentista); $("cDentista").value = c?.cedulaDentista ?? ""; }
  else $("cDentistaTxt").value = c?.cedulaDentista ?? "";
  if (!$("cRecep").hidden) { asegurarOpcion($("cRecep"), c?.idRecepcionista, c?.recepcionista); $("cRecep").value = c?.idRecepcionista ?? ""; }
  else $("cRecepTxt").value = c?.idRecepcionista ?? "";
  $("cEstadoWrap").hidden = Boolean(c);
  $("cEstado").value = "PENDIENTE";
  $("cMotivo").value = c?.motivo ?? "";
  mostrarError([]);
  dlgForm.showModal();
  $("cFecha").focus();
}
function leerForm() {
  const ced = ($("cDentista").hidden ? $("cDentistaTxt").value : $("cDentista").value).trim();
  const rec = Number($("cRecep").hidden ? $("cRecepTxt").value : $("cRecep").value);
  const d = { fechaCita: $("cFecha").value, horaCita: $("cHora").value, idPaciente: Number($("cPaciente").value),
              cedulaDentista: ced, idRecepcionista: rec, motivo: $("cMotivo").value.trim() };
  if (!editandoId) d.estado = $("cEstado").value;
  if (!d.motivo) delete d.motivo;
  return d;
}
function validar(d) {
  const err = [];
  if (!d.fechaCita) err.push("La fecha es obligatoria.");
  else if (!editandoId && d.fechaCita < iso(new Date())) err.push("No se pueden agendar citas en fechas pasadas.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.horaCita)) err.push("La hora es obligatoria (formato HH:MM).");
  if (!d.idPaciente) err.push("Selecciona al paciente.");
  if (!d.cedulaDentista) err.push("Indica al dentista.");
  if (!d.idRecepcionista) err.push("Indica a la recepcionista (el administrador debe elegirla).");
  return err;
}
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = leerForm(), err = validar(d);
  if (err.length) return mostrarError(err);
  $("btnGuardar").disabled = true;
  try {
    if (editandoId) await api("PUT", `/citas/${editandoId}`, d);
    else await api("POST", "/citas", d);
    dlgForm.close();
    avisar(editandoId ? "Cita reprogramada." : "Cita agendada.");
    cargar();
  } catch (x) { mostrarError([x.message, ...(x.detalles || [])]); }
  finally { $("btnGuardar").disabled = false; }
});
$("btnNueva").addEventListener("click", () => abrirForm(null));
$("btnCancelar").addEventListener("click", () => dlgForm.close());

/* ---------- Detalle: tratamientos y pagos de la cita ---------- */
function pintarDetalle(x) {
  const c = x.cita || x, r = x.resumen || {}, abierta = c.estado !== "CANCELADA";
  const trat = (x.tratamientos || []).map((t) => `<li><div class="adm-fila-trat">
      <span>${esc(t.tipoTratamiento)} \u00b7 ${dinero(t.costoAplicado ?? 0)}</span>
      <button class="adm-btn adm-btn--peligro adm-btn--mini" data-quitar="${esc(t.idTratamiento)}">Quitar</button></div></li>`).join("");
  const pagos = (x.pagos || []).map((g) => `<li>${esc(dia(g.fechaPago))} \u00b7 ${esc(g.metodoPago)} \u00b7 ${dinero(g.cantidad ?? 0)}<br><small>${esc(g.concepto || "")}</small></li>`).join("");
  $("detCuerpo").innerHTML = `
    <p><b>${esc(c.paciente)}</b> con ${esc(c.dentista)}<br>
       <small>${esc(dia(c.fechaCita))} ${esc(c.horaCita)} \u00b7 <span class="estado ${esc(c.estado)}">${esc(mayus(c.estado || ""))}</span> \u00b7 ${esc(c.motivo || "Sin motivo")}</small></p>
    <div class="adm-kpis">
      <div class="adm-kpi"><b>${dinero(r.totalTratamientos ?? 0)}</b>Tratamientos</div>
      <div class="adm-kpi"><b>${dinero(r.totalPagado ?? 0)}</b>Pagado</div>
      <div class="adm-kpi"><b>${dinero(r.saldoPendiente ?? 0)}</b>Saldo pendiente</div>
    </div>
    <h3>Tratamientos de la cita</h3>
    ${trat ? `<ul class="adm-lista">${trat}</ul>` : `<p class="vacio">A\u00fan no tiene tratamientos.</p>`}
    ${abierta ? `<div class="adm-agregar">
      <select id="selTrat" aria-label="Tratamiento"><option value="">Agregar tratamiento\u2026</option>${catalogo.map((t) => `<option value="${esc(t.id)}">${esc(t.tipoTratamiento)} (${dinero(t.costo ?? 0)})</option>`).join("")}</select>
      <input id="costoTrat" type="number" min="0" step="0.01" placeholder="Costo (opcional)" aria-label="Costo aplicado">
      <button class="adm-btn adm-btn--mini" data-agregar>Agregar</button></div>` : `<p class="adm-nota">La cita est\u00e1 cancelada: no admite tratamientos.</p>`}
    <h3>Pagos</h3>
    ${pagos ? `<ul class="adm-lista">${pagos}</ul>` : `<p class="vacio">Sin pagos registrados.</p>`}`;
}
async function verDetalle(id) {
  try { detalleId = id; pintarDetalle(await api("GET", `/citas/${id}`)); if (!dlgDet.open) dlgDet.showModal(); }
  catch (e) { avisar(e.message); }
}
$("detCuerpo").addEventListener("click", async (e) => {
  try {
    const q = e.target.closest("[data-quitar]");
    if (q) {
      if (!confirm("\u00bfQuitar este tratamiento de la cita?")) return;
      await api("DELETE", `/citas/${detalleId}/tratamientos/${q.dataset.quitar}`);
      avisar("Tratamiento quitado."); return verDetalle(detalleId);
    }
    if (e.target.closest("[data-agregar]")) {
      const idT = Number($("selTrat").value), costo = $("costoTrat").value;
      if (!idT) return avisar("Elige un tratamiento.");
      const cuerpo = { idTratamiento: idT };
      if (costo !== "") cuerpo.costoAplicado = Number(costo);
      await api("POST", `/citas/${detalleId}/tratamientos`, cuerpo);
      avisar("Tratamiento agregado."); return verDetalle(detalleId);
    }
  } catch (x) { avisar(x.message); }
});
$("btnCerrarDet").addEventListener("click", () => dlgDet.close());

cargarCatalogos().then(cargar);
