(() => {
const error = e => avisar(`${e.estado || ''} ${e.message}`);
const filas = (id, datos, columnas) => {
  $(id).innerHTML = datos.length
    ? datos.map(d => '<tr>' + columnas.map(c => `<td>${esc(c(d))}</td>`).join('') + '</tr>').join('')
    : `<tr><td colspan="${columnas.length}">Sin datos que mostrar.</td></tr>`;
};

async function ingresos() {
  const q = new URLSearchParams();
  if ($('fDesde').value) q.set('desde', $('fDesde').value);
  if ($('fHasta').value) q.set('hasta', $('fHasta').value);
  try {
    const r = await api('GET', '/reportes/ingresos' + (q.size ? '?' + q : ''));
    filas('tIngresos', r.datos, [d => d.mes, d => d.metodoPago, d => d.numPagos, d => dinero(d.total)]);
    $('totalIngresos').textContent = 'Total del periodo: ' + dinero(r.total);
  } catch (e) { error(e); }
}

api('GET', '/reportes/resumen').then(r => {
  $('nPacientes').textContent = r.pacientes;
  $('nAtendidas').textContent = r.citasAtendidas;
  $('nIngresos').textContent = dinero(r.ingresosTotales);
  $('nSaldo').textContent = dinero(r.saldoPendienteTotal);
}).catch(error);
api('GET', '/reportes/tratamientos').then(r => filas('tTratamientos', r.datos,
  [d => d.tipoTratamiento, d => d.vecesAplicado, d => dinero(d.totalFacturado)])).catch(error);
api('GET', '/reportes/saldos-pendientes').then(r => filas('tSaldos', r.datos,
  [d => d.paciente, d => dinero(d.totalTratamientos), d => dinero(d.totalPagado), d => dinero(d.saldoPendiente)])).catch(error);
$('fDesde').onchange = $('fHasta').onchange = ingresos;
ingresos();
})();
