(() => {
'use strict';
const $ = id => document.getElementById(id);
const dinero = n => Number(n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const persona = p => [p.nombre, p.apellidoPaterno, p.apellidoMaterno].filter(Boolean).join(' ');
const dia = f => String(f || '').slice(0, 10);

// Devuelve la lista completa, venga o no paginada
async function listar(recurso) {
  const r = await api('GET', `/${recurso}`);
  if (Array.isArray(r)) return r;
  const todo = r.datos.length < r.total ? [] : r.datos;
  for (let p = todo.length ? 2 : 1; todo.length < r.total; p++) {
    const sig = await api('GET', `/${recurso}?limite=100&pagina=${p}`);
    if (!sig.datos.length) break;
    todo.push(...sig.datos);
  }
  return todo;
}

// Campo: [clave, etiqueta, tipo, obligatorio, máximo u opciones]
const nombres = materno => [['nombre','Nombre','text',1,40], ['apellidoPaterno','Apellido paterno','text',1,40], ['apellidoMaterno','Apellido materno','text',materno,40]];
const contacto = [['telefono','Teléfono','tel',0,15], ['correo','Correo electrónico','email',1,80]];
const metodo = ['metodoPago','Método','select',1,['Efectivo','Tarjeta','Transferencia']];
const concepto = ['concepto','Concepto','conceptoTrat',0,100];   // lista de tratamientos; al elegir uno se llena la cantidad

const MODULOS = {
  dentistas: { clave: 'cedula', borrar: true,
    columnas: [['Cédula', d => d.cedula], ['Dentista', persona], ['Especialidad', d => d.especialidad], ['Teléfono', d => d.telefono], ['Correo', d => d.correo]],
    campos: [['cedula','Cédula','text',1,18], ['especialidad','Especialidad','text',0,50], ...nombres(1), ...contacto] },
  recepcionistas: { clave: 'id', borrar: true,
    columnas: [['Recepcionista', persona], ['Teléfono', d => d.telefono], ['Correo', d => d.correo], ['Domicilio', d => d.domicilio], ['Horario', d => d.horarioTrabajo]],
    campos: [...nombres(0), ...contacto, ['domicilio','Domicilio','text',0,100], ['fechaInicioTrabajo','Inicio de labores','date'], ['horarioTrabajo','Horario','text',0,50]] },
  tratamientos: { clave: 'id', borrar: true,
    columnas: [['Tratamiento', d => d.tipoTratamiento], ['Descripción', d => d.descripcion], ['Caso', d => d.caso], ['Costo', d => dinero(d.costo)]],
    campos: [['tipoTratamiento','Tratamiento','text',1,50], ['costo','Costo (MXN)','number',1], ['descripcion','Descripción','text',0,200], ['caso','Caso','text',0,150]] },
  pagos: { clave: 'idPago', borrar: true,
    columnas: [['Fecha', d => dia(d.fechaPago)], ['Cita', d => d.idCita], ['Paciente', d => d.paciente], ['Concepto', d => d.concepto], ['Método', d => d.metodoPago], ['Cantidad', d => dinero(d.cantidad)]],
    campos: [concepto, ['cantidad','Cantidad (MXN)','number',1], ['idCita','Cita','select',1,'citas'], metodo],
    alEditar: [concepto, metodo] },
  usuarios: { clave: 'id', borrar: true,
    columnas: [['Correo', d => d.correo], ['Persona', d => d.persona], ['Rol', d => d.rol], ['Estado', d => Number(d.activo) ? 'Activo' : 'Bloqueado']],
    campos: [['correo','Correo electrónico','email',1,80], ['password','Contraseña (8 a 72)','password',0,72], ['rol','Rol','select',1,['ADMINISTRADOR','DENTISTA','RECEPCIONISTA']], ['cedulaDentista','Dentista','select',0,'dentistas'], ['idRecepcionista','Recepcionista','select',0,'recepcionistas']] }
};

const recurso = document.body.dataset.modulo;
const M = MODULOS[recurso];
let datos = [], pagina = 1, editando = null;
const campos = () => (editando && M.alEditar) || M.campos;
const detalle = e => [e.estado, e.message, ...(e.detalles || [])].join(' ');

function avisar(texto) {
  const t = $('toast');
  t.textContent = texto; t.hidden = false;
  setTimeout(() => { t.hidden = true; }, 3000);
}
function nodo(etiqueta, props = {}) { return Object.assign(document.createElement(etiqueta), props); }

function pintar() {
  const q = $('buscar').value.trim().toLowerCase();
  const lista = datos.filter(d => M.columnas.some(c => String(c[1](d) ?? '').toLowerCase().includes(q)));
  const paginas = Math.max(1, Math.ceil(lista.length / 10));
  pagina = Math.min(pagina, paginas);
  $('filas').replaceChildren(...lista.slice((pagina - 1) * 10, pagina * 10).map(d => {
    const tr = nodo('tr');
    M.columnas.forEach(c => tr.append(nodo('td', { textContent: c[1](d) || '—' })));
    const acciones = nodo('td');
    const boton = (texto, fn) => acciones.append(nodo('button', { type: 'button', textContent: texto, className: 'adm-btn adm-btn--sec adm-btn--mini', onclick: fn }), ' ');
    if (!M.sinEditar) boton('Editar', () => abrir(d));
    if (recurso === 'usuarios') boton(Number(d.activo) ? 'Bloquear' : 'Activar', () => cambiarActivo(d));
    if (M.borrar) boton('Eliminar', () => eliminar(d));
    tr.append(acciones);
    return tr;
  }));
  $('sinFilas').hidden = lista.length > 0;
  $('pagInfo').textContent = `Página ${pagina} de ${paginas}`;
  $('ant').disabled = pagina === 1;
  $('sig').disabled = pagina === paginas;
  if (recurso === 'pagos') $('total').textContent = 'Total mostrado: ' + dinero(lista.reduce((s, p) => s + Number(p.cantidad), 0));
}

async function cargar() {
  try { datos = await listar(recurso); if (recurso === 'dentistas') datos.sort((a, b) => a.cedula.localeCompare(b.cedula, 'es', { numeric: true })); if (recurso === 'pagos') datos.sort((a, b) => a.idCita - b.idCita); pintar(); }
  catch (e) { avisar(detalle(e)); }
}

async function opciones(origen) {
  if (Array.isArray(origen)) return origen.map(v => [v, v]);
  let lista = await listar(origen);
  if (origen === 'citas') return lista.filter(c => c.estado !== 'CANCELADA')
    .map(c => [c.idCita, `#${c.idCita} ${c.paciente}, ${dia(c.fechaCita)} ${c.horaCita}`]);
  return lista.map(x => [x.cedula || x.id, persona(x)]);
}

function ajustarRol() {
  if (recurso !== 'usuarios') return;
  const rol = $('f_rol').value;
  $('f_cedulaDentista').parentElement.hidden = rol !== 'DENTISTA';
  $('f_idRecepcionista').parentElement.hidden = rol !== 'RECEPCIONISTA';
}

let otroConcepto = null;
const OTRO = '__otro__';

// Concepto del pago: lista de tratamientos. Al elegir uno se llena la cantidad con su costo.
async function construirConcepto(caja, k, etiqueta, d) {
  const sel = nodo('select', { id: 'f_' + k });
  sel.add(new Option('Selecciona un concepto', ''));
  let trat = [];
  try { trat = await listar('tratamientos'); } catch (e) { /* si falla, queda solo "Otro concepto" */ }
  const costos = new Map();
  trat.forEach(t => {
    const texto = ('Pago de ' + String(t.tipoTratamiento).toLowerCase()).slice(0, 100);
    costos.set(texto, t.costo);
    sel.add(new Option(`${t.tipoTratamiento} (${dinero(t.costo)})`, texto));
  });
  sel.add(new Option('Otro concepto…', OTRO));

  const cajaOtro = nodo('div', { className: 'adm-campo adm-campo--ancho' });
  const otro = nodo('input', { id: 'f_conceptoOtro', type: 'text', maxLength: 100, placeholder: 'Escribe el concepto', autocomplete: 'off' });
  cajaOtro.append(nodo('label', { htmlFor: otro.id, textContent: 'Otro concepto' }), otro);
  cajaOtro.style.display = 'none';
  otroConcepto = cajaOtro;
  const mostrarOtro = () => { cajaOtro.style.display = sel.value === OTRO ? '' : 'none'; };

  sel.onchange = () => {
    mostrarOtro();
    const cant = $('f_cantidad');                       // solo existe al registrar un pago nuevo
    if (cant && costos.has(sel.value)) cant.value = Number(costos.get(sel.value)).toFixed(2);
    if (sel.value === OTRO) otro.focus();
  };

  // Al editar: se selecciona el concepto actual; si no es de la lista queda como "Otro concepto"
  const actual = d?.[k] ?? '';
  if (actual) {
    if (costos.has(actual)) sel.value = actual;
    else { sel.value = OTRO; otro.value = actual; }
    mostrarOtro();
  }
  caja.append(nodo('label', { htmlFor: sel.id, textContent: etiqueta }), sel);
  return caja;
}

async function abrir(d) {
  editando = d || null;
  otroConcepto = null;
  try {
    const cajas = await Promise.all(campos().map(async ([k, etiqueta, tipo, req, extra]) => {
      const caja = nodo('div', { className: 'adm-campo' });
      if (tipo === 'conceptoTrat') return construirConcepto(caja, k, etiqueta, d);
      const input = nodo(tipo === 'select' ? 'select' : 'input', { id: 'f_' + k });
      if (tipo === 'select') (await opciones(extra)).forEach(([v, t]) => input.add(new Option(t, v)));
      else {
        input.type = tipo;
        if (extra) input.maxLength = extra;
        if (tipo === 'number') { input.min = k === 'cantidad' ? '0.01' : '0'; input.step = '0.01'; }
      }
      const valor = d?.[k] ?? null;
      if (valor !== null) input.value = tipo === 'date' ? dia(valor) : valor;
      if (d && k === M.clave) input.readOnly = true;
      caja.append(nodo('label', { htmlFor: input.id, textContent: etiqueta + (req ? ' *' : '') }), input);
      return caja;
    }));
    const orden = [...cajas];
    if (otroConcepto) {            // el cuadro "Otro concepto" va debajo de concepto y cantidad
      let i = orden.findIndex(c => c.querySelector('#f_cantidad'));
      if (i < 0) i = orden.findIndex(c => c.querySelector('#f_concepto'));
      orden.splice(i + 1, 0, otroConcepto);
    }
    $('campos').replaceChildren(...orden);
  } catch (e) { return avisar(detalle(e)); }
  $('formTitulo').textContent = d ? 'Editar registro' : $('btnNuevo').textContent;
  $('formError').hidden = true;
  $('btnGuardar').disabled = false;
  if (recurso === 'usuarios') $('f_rol').onchange = ajustarRol;
  ajustarRol();
  $('dlgForm').showModal();
}

function validar(v) {
  for (const [k, etiqueta, tipo, req] of campos()) {
    if (req && v[k] === '') return `Completa el campo «${etiqueta}».`;
    if (tipo === 'email' && v[k] && !/^\S+@\S+\.\S+$/.test(v[k])) return 'El correo no es válido.';
    if (tipo === 'tel' && v[k] && !/^\d{10,15}$/.test(v[k])) return 'El teléfono debe tener de 10 a 15 dígitos.';
    if (tipo === 'number' && Number(v[k]) < (k === 'cantidad' ? 0.01 : 0)) return `Revisa el campo «${etiqueta}».`;
  }
  if (recurso === 'usuarios') {
    if ((!editando || v.password) && v.password.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
    if (v.rol === 'DENTISTA' && !v.cedulaDentista) return 'Elige el dentista.';
    if (v.rol === 'RECEPCIONISTA' && !v.idRecepcionista) return 'Elige el recepcionista.';
  }
  return '';
}

$('form').onsubmit = async ev => {
  ev.preventDefault();
  const v = Object.fromEntries(campos().map(([k, , tipo]) => {
    const x = $('f_' + k).value;
    return [k, tipo === 'password' ? x : x.trim()];
  }));
  if (recurso === 'pagos' && v.concepto === OTRO) v.concepto = ($('f_conceptoOtro').value || '').trim();
  let error = validar(v);
  if (!error) {
    const password = v.password;
    delete v.password;
    for (const [k, , tipo] of campos()) {
      if (v[k] === '') v[k] = null;
      else if (k in v && (tipo === 'number' || k === 'idCita' || k === 'idRecepcionista')) v[k] = Number(v[k]);
    }
    if (recurso === 'usuarios') {
      if (v.rol !== 'DENTISTA') delete v.cedulaDentista;
      if (v.rol !== 'RECEPCIONISTA') delete v.idRecepcionista;
      if (!editando) v.password = password;
    }
    $('btnGuardar').disabled = true;
    try {
      const id = editando && encodeURIComponent(editando[M.clave]);
      await api(editando ? 'PUT' : 'POST', editando ? `/${recurso}/${id}` : `/${recurso}`, v);
      if (editando && password) await api('PATCH', `/usuarios/${id}/password`, { password });
      $('dlgForm').close(); avisar('Cambios guardados'); await cargar();
    } catch (e) { error = detalle(e); }
    $('btnGuardar').disabled = false;
  }
  $('formError').textContent = error || ''; $('formError').hidden = !error;
};

async function eliminar(d) {
  if (!confirm('¿Eliminar este registro? No se puede deshacer.')) return;
  try { await api('DELETE', `/${recurso}/${encodeURIComponent(d[M.clave])}`); avisar('Registro eliminado'); await cargar(); }
  catch (e) { avisar(detalle(e)); }
}

async function cambiarActivo(d) {
  try { await api('PATCH', `/usuarios/${d.id}/activo`, { activo: !Number(d.activo) }); avisar('Estado actualizado'); await cargar(); }
  catch (e) { avisar(detalle(e)); }
}

$('btnNuevo').onclick = () => abrir();
$('btnCancelar').onclick = () => $('dlgForm').close();
$('buscar').oninput = () => { pagina = 1; pintar(); };
$('ant').onclick = () => { pagina--; pintar(); };
$('sig').onclick = () => { pagina++; pintar(); };
cargar();
})();







