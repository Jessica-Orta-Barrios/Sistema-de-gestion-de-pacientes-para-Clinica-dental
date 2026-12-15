(() => {
let datos = [];
function pintar() {
  const q = $('buscar').value.trim().toLowerCase();
  const lista = datos.filter(h => `${h.paciente} ${h.diagnostico}`.toLowerCase().includes(q));
  $('filas').innerHTML = lista.map(h => '<tr>' +
    [h.paciente, String(h.fechaApertura || '').slice(0, 10), h.diagnostico, h.alergias, h.enfermedades]
      .map(v => `<td>${esc(v || '—')}</td>`).join('') + '</tr>').join('');
  $('vacio').hidden = lista.length > 0;
}
$('buscar').oninput = pintar;
api('GET', '/historial')
  .then(r => { datos = Array.isArray(r) ? r : r.datos; pintar(); })
  .catch(e => avisar(`${e.estado || ''} ${e.message}`));
})();
