/* Inicio del administrador: GET /reportes/resumen y GET /citas (próximas) */
const hoy = new Date();
const parte = hoy.getHours() < 12 ? "Buenos días" : hoy.getHours() < 19 ? "Buenas tardes" : "Buenas noches";
const nombre = sesion.correo.split("@")[0];
$("saludo").textContent = `${parte}, ${nombre.charAt(0).toUpperCase() + nombre.slice(1)}`;
$("fecha").textContent = hoy.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

async function cargarResumen() {
  try {
    const r = await api("GET", "/reportes/resumen");
    $("nPacientes").textContent = r.pacientes;
    $("nDentistas").textContent = r.dentistas;
    $("nAtendidas").textContent = r.citasAtendidas;
    $("nIngresos").textContent = dinero(r.ingresosTotales);
    $("nSaldo").textContent = dinero(r.saldoPendienteTotal);
    const max = Math.max(1, ...r.citasPorEstado.map((e) => e.total));
    $("barras").innerHTML = r.citasPorEstado.map((e) => `<li class="barra">
        <span>${esc(mayus(e.estado))}</span>
        <div class="barra__pista"><div class="barra__relleno ${esc(e.estado)}" style="width:${Math.round((e.total / max) * 100)}%"></div></div>
        <b>${esc(e.total)}</b></li>`).join("");
    $("sinBarras").hidden = r.citasPorEstado.length > 0;
  } catch (e) { avisar(e.message); }
}

async function cargarProximas() {
  try {
    const r = await api("GET", `/citas?desde=${iso(hoy)}&limite=6`);
    $("proximas").innerHTML = r.datos.map((c) => `<li class="prox">
        <span><b>${esc(new Date(c.fechaCita + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" }))}</b><br><small>${esc(c.horaCita)}</small></span>
        <span>${esc(c.paciente)}<br><small>${esc(c.dentista)}</small></span>
        <span class="estado ${esc(c.estado)}">${esc(mayus(c.estado))}</span></li>`).join("");
    $("sinProximas").hidden = r.datos.length > 0;
  } catch (e) { avisar(e.message); }
}

cargarResumen();
cargarProximas();
