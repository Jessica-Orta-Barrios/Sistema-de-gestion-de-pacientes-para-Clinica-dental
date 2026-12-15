/* Mis citas del dentista: GET /citas con filtros y PATCH /citas/:id/estado */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
$("fDesde").value = iso(new Date()); // por defecto: de hoy en adelante

async function buscar() {
  const p = new URLSearchParams({ limite: 100 });
  if ($("fDesde").value) p.set("desde", $("fDesde").value);
  if ($("fHasta").value) p.set("hasta", $("fHasta").value);
  if ($("fEstado").value) p.set("estado", $("fEstado").value);
  $("vacio").hidden = true;
  try {
    const r = await api("GET", "/citas?" + p); r.total = r.total ?? r.datos.length;
    $("cuenta").textContent = `${r.total} cita${r.total === 1 ? "" : "s"} encontrada${r.total === 1 ? "" : "s"}`;
    $("listaCitas").innerHTML = r.datos.map((c) => {
      const abierta = c.estado === "PENDIENTE" || c.estado === "CONFIRMADA";
      const dia = new Date(c.fechaCita + "T00:00:00").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
      return `<li class="cita cita--ext">
        <span class="cita__hora cita__fecha">${esc(c.horaCita)}<small>${esc(dia)}</small></span>
        <div><p class="cita__paciente">${esc(c.paciente)}</p><p class="cita__motivo">${esc(c.motivo || "Sin motivo registrado")}</p></div>
        <span class="estado ${esc(c.estado)}">${esc(c.estado.charAt(0) + c.estado.slice(1).toLowerCase())}</span>
        <div class="acciones">${abierta
          ? `<button class="btn-atender" data-id="${esc(c.idCita)}" data-estado="ATENDIDA">Marcar atendida</button>
             <button class="btn-cancelar" data-id="${esc(c.idCita)}" data-estado="CANCELADA">Cancelar</button>` : ""}</div>
      </li>`;
    }).join("");
    if (!r.datos.length) { $("vacio").textContent = "No hay citas con esos filtros."; $("vacio").hidden = false; }
  } catch (e) {
    $("listaCitas").innerHTML = ""; $("cuenta").textContent = "";
    $("vacio").textContent = e.message; $("vacio").hidden = false;
  }
}

$("filtros").addEventListener("submit", (e) => { e.preventDefault(); buscar(); });
$("listaCitas").addEventListener("click", async (ev) => {
  const b = ev.target.closest("button[data-id]");
  if (!b) return;
  if (b.dataset.estado === "CANCELADA" && !confirm("¿Cancelar esta cita? Ya no podrá cambiarse.")) return;
  b.disabled = true;
  try {
    await api("PATCH", `/citas/${b.dataset.id}/estado`, { estado: b.dataset.estado });
    avisar(b.dataset.estado === "ATENDIDA" ? "Cita marcada como atendida." : "Cita cancelada.");
    buscar();
  } catch (e) { avisar(e.message); b.disabled = false; }
});

buscar();
