// Validaciones de los datos que llegan del frontend (antes de tocar la base de datos).

const texto = (v) => (typeof v === 'string' ? v.trim() : '');

function fechaValida(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(f + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f; // rechaza 2026-02-31
}

function hoyISO() {
  const h = new Date();
  const mes = String(h.getMonth() + 1).padStart(2, '0');
  const dia = String(h.getDate()).padStart(2, '0');
  return `${h.getFullYear()}-${mes}-${dia}`;
}

function calcularEdad(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  const hoy = new Date();
  let edad = hoy.getFullYear() - a;
  if (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d)) edad--;
  return edad;
}

// Devuelve { errores: [...], datos: {...} }. Si errores esta vacio, los datos son validos.
function validarPaciente(body) {
  const b = body || {};
  const errores = [];

  const nombre = texto(b.nombre);
  const apellidoPaterno = texto(b.apellidoPaterno);
  const apellidoMaterno = texto(b.apellidoMaterno);
  const telefono = texto(b.telefono);
  const correo = texto(b.correo).toLowerCase();
  const fechaNacimiento = texto(b.fechaNacimiento);

  if (!nombre) errores.push('nombre es obligatorio');
  else if (nombre.length > 40) errores.push('nombre admite maximo 40 caracteres');

  if (!apellidoPaterno) errores.push('apellidoPaterno es obligatorio');
  else if (apellidoPaterno.length > 40) errores.push('apellidoPaterno admite maximo 40 caracteres');

  if (apellidoMaterno.length > 40) errores.push('apellidoMaterno admite maximo 40 caracteres');

  if (!/^[0-9]{10,15}$/.test(telefono)) errores.push('telefono debe tener solo digitos (de 10 a 15)');

  if (correo) {
    if (correo.length > 80) errores.push('correo admite maximo 80 caracteres');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) errores.push('correo no tiene un formato valido');
  }

  let edad = null;
  if (!fechaValida(fechaNacimiento)) {
    errores.push('fechaNacimiento debe tener el formato AAAA-MM-DD y ser una fecha real');
  } else if (fechaNacimiento > hoyISO()) {
    errores.push('fechaNacimiento no puede ser futura');
  } else {
    edad = calcularEdad(fechaNacimiento);
    if (edad < 1 || edad > 120) errores.push('la edad calculada debe estar entre 1 y 120 anos');
  }

  return {
    errores,
    datos: {
      nombre,
      apellidoPaterno,
      apellidoMaterno: apellidoMaterno || null, // Oracle guarda '' como NULL
      telefono,
      correo: correo || null,
      fechaNacimiento,
      edad
    }
  };
}

module.exports = { validarPaciente };
