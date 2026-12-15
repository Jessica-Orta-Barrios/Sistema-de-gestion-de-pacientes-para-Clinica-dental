/* Pacientes (administrador). Rutas: GET/POST /pacientes, PUT/DELETE /pacientes/:id, GET /pacientes/:id/expediente
   Tabla Oracle: PACIENTE (nombre, apellido_p, apellido_m, edad, telefono, correo, fecha_nacimiento) */
const LIMITE = 10;
let pagina = 1, editandoId = null, temporizador;
const cache = new Map();                       // id -> paciente (para editar sin volver a pedirlo)
const dlgForm = $("dlgForm"), dlgExp = $("dlgExp"), form = $("form");

const nombreCompleto = (p) => [p.nombre, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");
const dia = (f) => f ? new Date(String(f).slice(0, 10) + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "\u2014";

/* ---------- Lista ---------- */
async function cargar() {
  try {
    const q = encodeURIComponent($("buscar").value.trim());
    const r = await api("GET", `/pacientes?buscar=${q}&pagina=${pagina}&limite=${LIMITE}`);
    cache.clear();
    r.datos.forEach((p) => cache.set(String(p.id), p));
    $("filas").innerHTML = r.datos.map((p) => `<tr>
        <td><b>${esc(nombreCompleto(p))}</b></td>
        <td>${esc(p.edad ?? "\u2014")}</td>
        <td>${esc(p.telefono)}</td>
        <td>${esc(p.correo || "\u2014")}</td>
        <td><div class="adm-acciones">
          <button class="adm-btn adm-btn--sec adm-btn--mini" data-accion="expediente" data-id="${esc(p.id)}">Expediente</button>
          <button class="adm-btn adm-btn--sec adm-btn--mini" data-accion="editar" data-id="${esc(p.id)}">Editar</button>
          <button class="adm-btn adm-btn--peligro adm-btn--mini" data-accion="eliminar" data-id="${esc(p.id)}">Eliminar</button>
        </div></td></tr>`).join("");
    $("sinFilas").hidden = r.datos.length > 0;
    const paginas = Math.max(1, Math.ceil(r.total / LIMITE));
    $("pagInfo").textContent = `P\u00e1gina ${pagina} de ${paginas} \u00b7 ${r.total} paciente(s)`;
    $("ant").disabled = pagina <= 1;
    $("sig").disabled = pagina >= paginas;
  } catch (e) { avisar(e.message); }
}

$("buscar").addEventListener("input", () => { clearTimeout(temporizador); temporizador = setTimeout(() => { pagina = 1; cargar(); }, 300); });
$("ant").addEventListener("click", () => { pagina--; cargar(); });
$("sig").addEventListener("click", () => { pagina++; cargar(); });

$("filas").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-accion]");
  if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.accion === "editar") abrirForm(cache.get(id));
  if (b.dataset.accion === "eliminar") eliminar(id);
  if (b.dataset.accion === "expediente") verExpediente(id);
});

/* ---------- Formulario ---------- */
function mostrarError(lista) {
  const e = $("formError");
  e.innerHTML = lista.filter(Boolean).map(esc).join("<br>");
  e.hidden = lista.filter(Boolean).length === 0;
}

function abrirForm(p) {
  editandoId = p ? p.id : null;
  $("formTitulo").textContent = p ? "Editar paciente" : "Nuevo paciente";
  $("fNombre").value = p?.nombre ?? "";
  $("fPaterno").value = p?.apellidoPaterno ?? "";
  $("fMaterno").value = p?.apellidoMaterno ?? "";
  $("fNacimiento").value = p?.fechaNacimiento ? String(p.fechaNacimiento).slice(0, 10) : "";
  $("fTelefono").value = p?.telefono ?? "";
  $("fCorreo").value = p?.correo ?? "";
  mostrarError([]);
  dlgForm.showModal();
  $("fNombre").focus();
}

function leerForm() {
  const d = {
    nombre: $("fNombre").value.trim(),
    apellidoPaterno: $("fPaterno").value.trim(),
    apellidoMaterno: $("fMaterno").value.trim(),
    fechaNacimiento: $("fNacimiento").value,
    telefono: $("fTelefono").value.trim(),
    correo: $("fCorreo").value.trim(),
  };
  Object.keys(d).forEach((k) => { if (d[k] === "") delete d[k]; });   // los opcionales vac\u00edos no se env\u00edan
  return d;
}

function validar(d) {
  const err = [];
  if (!d.nombre) err.push("El nombre es obligatorio.");
  if (!d.apellidoPaterno) err.push("El apellido paterno es obligatorio.");
  if (!d.fechaNacimiento) err.push("La fecha de nacimiento es obligatoria.");
  else if (d.fechaNacimiento > iso(new Date())) err.push("La fecha de nacimiento no puede ser futura.");
  if (!d.telefono || !/^\d{10,15}$/.test(d.telefono)) err.push("El tel\u00e9fono debe tener de 10 a 15 d\u00edgitos.");
  if (d.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correo)) err.push("El correo no tiene un formato v\u00e1lido.");
  return err;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = leerForm(), err = validar(d);
  if (err.length) return mostrarError(err);
  $("btnGuardar").disabled = true;
  try {
    if (editandoId) await api("PUT", `/pacientes/${editandoId}`, d);
    else await api("POST", "/pacientes", d);
    dlgForm.close();
    avisar(editandoId ? "Paciente actualizado." : "Paciente registrado.");
    cargar();
  } catch (x) { mostrarError([x.message, ...(x.detalles || [])]); }
  finally { $("btnGuardar").disabled = false; }
});

$("btnNuevo").addEventListener("click", () => abrirForm(null));
$("btnCancelar").addEventListener("click", () => dlgForm.close());

/* ---------- Eliminar ---------- */
async function eliminar(id) {
  const p = cache.get(String(id));
  if (!confirm(`\u00bfEliminar a ${nombreCompleto(p)}? Esta acci\u00f3n no se puede deshacer.`)) return;
  try {
    await api("DELETE", `/pacientes/${id}`);
    avisar("Paciente eliminado.");
    if (cache.size === 1 && pagina > 1) pagina--;
    cargar();
  } catch (e) {
    avisar(e.estado === 409 ? "No se puede eliminar: el paciente tiene citas o historial." : e.message);
  }
}

/* ---------- Expediente ---------- */
const bloqueLista = (titulo, items, fila) => `<h3>${titulo}</h3>` + (items && items.length
  ? `<ul class="adm-lista">${items.map(fila).join("")}</ul>` : `<p class="vacio">Sin registros.</p>`);

async function verExpediente(id) {
  try {
    const x = await api("GET", `/pacientes/${id}/expediente`);
    const p = x.paciente || cache.get(String(id)), r = x.resumen || {};
    $("expCuerpo").innerHTML = `
      <p><b>${esc(nombreCompleto(p))}</b><br><small>${esc(p.edad ?? "\u2014")} a\u00f1os \u00b7 ${esc(p.telefono)} \u00b7 ${esc(p.correo || "sin correo")}</small></p>
      <div class="adm-kpis">
        <div class="adm-kpi"><b>${dinero(r.totalTratamientos ?? 0)}</b>Tratamientos</div>
        <div class="adm-kpi"><b>${dinero(r.totalPagado ?? 0)}</b>Pagado</div>
        <div class="adm-kpi"><b>${dinero(r.saldoPendiente ?? 0)}</b>Saldo pendiente</div>
      </div>
      ${bloqueLista("Historial cl\u00ednico", x.historial, (h) => `<li><b>${esc(h.diagnostico || "Sin diagn\u00f3stico")}</b><br><small>Alergias: ${esc(h.alergias || "\u2014")} \u00b7 Enfermedades: ${esc(h.enfermedades || "\u2014")} \u00b7 Apertura: ${esc(dia(h.fechaApertura))}</small></li>`)}
      ${bloqueLista("Citas", x.citas, (c) => `<li>${esc(dia(c.fechaCita))} ${esc(c.horaCita || "")} \u00b7 ${esc(mayus(c.estado || ""))}<br><small>${esc(c.motivo || "Sin motivo")} \u00b7 ${esc(c.dentista || "")}</small></li>`)}
      ${bloqueLista("Tratamientos", x.tratamientos, (t) => `<li>${esc(t.tipoTratamiento || t.tratamiento || "Tratamiento")} \u00b7 ${dinero(t.costoAplicado ?? t.costo ?? 0)}</li>`)}
      ${bloqueLista("Pagos", x.pagos, (g) => `<li>${esc(dia(g.fechaPago))} \u00b7 ${esc(g.metodoPago || "")} \u00b7 ${dinero(g.cantidad ?? 0)}<br><small>${esc(g.concepto || "")}</small></li>`)}`;
    dlgExp.showModal();
  } catch (e) { avisar(e.message); }
}
$("btnCerrarExp").addEventListener("click", () => dlgExp.close());

cargar();
