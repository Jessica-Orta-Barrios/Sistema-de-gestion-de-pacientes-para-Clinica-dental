/* Pacientes del dentista (solo lectura): GET /pacientes y GET /pacientes/:id/expediente */
const dinero = (n) => Number(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fecha = (f) => new Date(f + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
const nombreDe = (p) => [p.nombre, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(" ");
const mayus = (t) => t.charAt(0) + t.slice(1).toLowerCase();

async function buscar() {
  $("vacio").hidden = true;
  try {
    const r = await api("GET", "/pacientes?limite=100&buscar=" + encodeURIComponent($("buscar").value.trim()));
    $("cuenta").textContent = `${r.total} paciente${r.total === 1 ? "" : "s"}`;
    $("listaPacientes").innerHTML = r.datos.map((p) => `<li class="item item--paciente">
        <div><p class="item__tipo">${esc(nombreDe(p))}</p>
        <p class="item__desc">${p.edad != null ? esc(p.edad) + " años · " : ""}${esc(p.telefono || "Sin teléfono")}${p.correo ? " · " + esc(p.correo) : ""}</p></div>
        <button class="btn-atender" data-id="${esc(p.id)}">Ver expediente</button></li>`).join("");
    if (!r.datos.length) { $("vacio").textContent = "No se encontraron pacientes."; $("vacio").hidden = false; }
  } catch (e) { $("listaPacientes").innerHTML = ""; $("vacio").textContent = e.message; $("vacio").hidden = false; }
}

function lista(items, vacio) {
  return items.length ? `<ul class="lista">${items.join("")}</ul>` : `<p class="vacio">${vacio}</p>`;
}

async function verExpediente(id) {
  try {
    const x = await api("GET", `/pacientes/${id}/expediente`);
    const p = x.paciente, h = x.historial[0], r = x.resumen;
    $("expediente").innerHTML = `
      <h2>Expediente de ${esc(nombreDe(p))}</h2>
      <dl class="datos">
        <div><dt>Edad</dt><dd>${p.edad != null ? esc(p.edad) + " años" : "—"}</dd></div>
        <div><dt>Nacimiento</dt><dd>${p.fechaNacimiento ? esc(fecha(p.fechaNacimiento)) : "—"}</dd></div>
        <div><dt>Teléfono</dt><dd>${esc(p.telefono || "—")}</dd></div>
        <div><dt>Correo</dt><dd>${esc(p.correo || "—")}</dd></div>
      </dl>
      <div class="resumen">
        <article class="dato"><span class="dato__num">${dinero(r.totalTratamientos)}</span><span>Tratamientos</span></article>
        <article class="dato"><span class="dato__num">${dinero(r.totalPagado)}</span><span>Pagado</span></article>
        <article class="dato"><span class="dato__num">${dinero(r.saldoPendiente)}</span><span>Saldo pendiente</span></article>
      </div>
      <h3 class="sub">Historial clínico</h3>
      ${h ? `<p class="nota"><b>Diagnóstico:</b> ${esc(h.diagnostico)}<br><b>Alergias:</b> ${esc(h.alergias || "Ninguna registrada")}<br><b>Enfermedades:</b> ${esc(h.enfermedades || "Ninguna registrada")}</p>`
          : `<p class="vacio">Este paciente aún no tiene historial.</p>`}
      <h3 class="sub">Citas contigo</h3>
      ${lista(x.citas.map((c) => `<li class="item item--mini"><span>${esc(fecha(c.fechaCita))}<br><small>${esc(c.horaCita)}</small></span><span>${esc(c.motivo || "Sin motivo")}</span><span class="estado ${esc(c.estado)}">${esc(mayus(c.estado))}</span></li>`), "Sin citas.")}
      <h3 class="sub">Tratamientos aplicados</h3>
      ${lista(x.tratamientos.map((t) => `<li class="item item--mini"><span>Cita ${esc(t.idCita)}</span><span>${esc(t.tipoTratamiento)}</span><span class="item__costo">${dinero(t.costoAplicado)}</span></li>`), "Sin tratamientos.")}
      <h3 class="sub">Pagos</h3>
      ${lista(x.pagos.map((g) => `<li class="item item--mini"><span>${esc(fecha(g.fechaPago))}</span><span>${esc(g.metodoPago)}${g.concepto ? " · " + esc(g.concepto) : ""}</span><span class="item__costo">${dinero(g.cantidad)}</span></li>`), "Sin pagos registrados.")}`;
    $("expediente").hidden = false;
    $("expediente").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) { avisar(e.message); }
}

let espera;
$("buscar").addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(buscar, 300); });
$("listaPacientes").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-id]");
  if (b) verExpediente(b.dataset.id);
});

buscar();
