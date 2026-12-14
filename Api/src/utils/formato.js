// Utilidades de formato compartidas.

// { ID_CITA: 1, FECHA_CITA: '...' }  ->  { idCita: 1, fechaCita: '...' }
function camel(fila) {
  const salida = {};
  for (const [clave, valor] of Object.entries(fila)) {
    salida[clave.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase())] = valor;
  }
  return salida;
}

// Redondea dinero a 2 decimales (evita 0.1 + 0.2 = 0.30000000000000004)
function dinero(n) {
  return Math.round(n * 100) / 100;
}

// Lee ?pagina= y ?limite= de la URL. "salto" = cuantas filas omitir.
function paginacion(query, limiteDefecto = 20, limiteMax = 100) {
  const pagina = Math.max(parseInt(query.pagina, 10) || 1, 1);
  const limite = Math.min(Math.max(parseInt(query.limite, 10) || limiteDefecto, 1), limiteMax);
  return { pagina, limite, salto: (pagina - 1) * limite };
}

// Para router.param('id', paramEntero): rechaza ids que no sean enteros positivos.
function paramEntero(req, res, next, valor) {
  if (!/^[1-9]\d{0,8}$/.test(valor)) return res.status(400).json({ error: 'id invalido' });
  next();
}

// Para router.param('cedula', paramCedula)
function paramCedula(req, res, next, valor) {
  if (!/^[A-Za-z0-9-]{1,18}$/.test(valor)) return res.status(400).json({ error: 'cedula invalida' });
  next();
}

module.exports = { camel, dinero, paginacion, paramEntero, paramCedula };
