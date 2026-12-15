/* Historial clínico del dentista: pacientes con cita (GET /citas) + /historial (GET, POST, PUT) */
let pacientes = [], historiales = {}, actual = null;

function pintar() {
  $("listaPacientes").innerHTML = pacientes.map((p) => {
    const h = historiales[p.id];
    return `<li class="item item--pac">
      <p class="item__tipo">${esc(p.nombre)}</p>
      <span class="badge-hist ${h ? "con" : ""}">${h ? "Con historial" : "Sin historial"}</span>
      <button class="btn-atender" data-id="${esc(p.id)}">${h ? "Abrir" : "Crear historial"}</button></li>`;
  }).join("");
  $("vacio").hidden = pacientes.length > 0;
}

function abrir(id) {
  actual = pacientes.find((p) => p.id === id);
  const h = historiales[id];
  $("tituloEditor").textContent = "Historial de " + actual.nombre;
  $("fDiag").value = h ? h.diagnostico || "" : "";
  $("fAlerg").value = h ? h.alergias || "" : "";
  $("fEnf").value = h ? h.enfermedades || "" : "";
  $("infoApertura").textContent = h
    ? "Abierto el " + new Date(h.fechaApertura + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })
    : "Este paciente aún no tiene historial.";
  $("btnGuardar").textContent = h ? "Guardar cambios" : "Crear historial";
  $("editor").hidden = false;
  $("editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function iniciar() {
  try {
    const [c, h] = await Promise.all([api("GET", "/citas?limite=200"), api("GET", "/historial")]);
    const m = new Map();
    c.datos.forEach((x) => m.set(x.idPaciente, { id: x.idPaciente, nombre: x.paciente }));
    pacientes = [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    h.datos.forEach((x) => (historiales[x.idPaciente] = x));
    pintar();
  } catch (e) { avisar(e.message); }
}

$("listaPacientes").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-id]");
  if (b) abrir(Number(b.dataset.id));
});

$("formHist").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const datos = { diagnostico: $("fDiag").value, alergias: $("fAlerg").value, enfermedades: $("fEnf").value };
  const h = historiales[actual.id];
  try {
    const r = h
      ? await api("PUT", `/historial/${h.idHistorial}`, datos)
      : await api("POST", "/historial", { idPaciente: actual.id, ...datos });
    historiales[actual.id] = r;
    pintar(); abrir(actual.id);
    avisar(h ? "Historial actualizado." : "Historial creado.");
  } catch (e) { avisar(e.detalles && e.detalles.length ? e.detalles.join(" · ") : e.message); }
});

iniciar();
