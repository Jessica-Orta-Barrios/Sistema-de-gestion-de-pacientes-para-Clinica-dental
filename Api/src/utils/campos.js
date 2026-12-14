// Validador de campos reutilizable. Uso:
//   const v = validador(req.body);
//   const nombre = v.texto('nombre', { obligatorio: true, max: 40 });
//   const fecha  = v.fecha('fechaCita', { obligatorio: true });
//   if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
// Cada funcion devuelve el valor limpio, o null si no vino o es invalido (y anota el error).

const vacio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function fechaValida(f) {
  if (typeof f !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(f + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f; // rechaza 2026-02-31
}

function hoyISO() {
  const h = new Date();
  const mes = String(h.getMonth() + 1).padStart(2, '0');
  const dia = String(h.getDate()).padStart(2, '0');
  return `${h.getFullYear()}-${mes}-${dia}`;
}

function validador(entrada) {
  const b = entrada && typeof entrada === 'object' ? entrada : {};
  const errores = [];

  function falta(n, obligatorio) {
    if (obligatorio) errores.push(`${n} es obligatorio`);
    return null;
  }

  return {
    errores,

    texto(n, { obligatorio = false, max = 100 } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      if (typeof v !== 'string') { errores.push(`${n} debe ser texto`); return null; }
      const t = v.trim();
      if (t.length > max) { errores.push(`${n} admite maximo ${max} caracteres`); return null; }
      return t;
    },

    entero(n, { obligatorio = false, min = 1, max = 999999999 } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      let num = null;
      if (typeof v === 'number') num = v;
      else if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) num = Number(v.trim());
      if (!Number.isInteger(num) || num < min || num > max) {
        errores.push(`${n} debe ser un numero entero entre ${min} y ${max}`);
        return null;
      }
      return num;
    },

    // Dinero: maximo 2 decimales
    numero(n, { obligatorio = false, min = 0, max = 999999.99 } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      let num = NaN;
      if (typeof v === 'number') num = v;
      else if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) num = Number(v.trim());
      if (!Number.isFinite(num) || num < min || num > max || Math.abs(num * 100 - Math.round(num * 100)) > 1e-6) {
        errores.push(`${n} debe ser un numero entre ${min} y ${max} con maximo 2 decimales`);
        return null;
      }
      return num;
    },

    fecha(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      if (!fechaValida(typeof v === 'string' ? v.trim() : v)) {
        errores.push(`${n} debe tener el formato AAAA-MM-DD y ser una fecha real`);
        return null;
      }
      return v.trim();
    },

    hora(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())) {
        errores.push(`${n} debe tener el formato HH:MM (24 horas)`);
        return null;
      }
      return v.trim();
    },

    correo(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      const c = typeof v === 'string' ? v.trim().toLowerCase() : '';
      if (c.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) {
        errores.push(`${n} no tiene un formato valido`);
        return null;
      }
      return c;
    },

    telefono(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      const t = typeof v === 'string' ? v.trim() : '';
      if (!/^[0-9]{10,15}$/.test(t)) {
        errores.push(`${n} debe tener solo digitos (de 10 a 15)`);
        return null;
      }
      return t;
    },

    // Acepta mayusculas/minusculas y devuelve el valor tal como esta en la lista
    opcion(n, lista, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      const encontrado = typeof v === 'string'
        ? lista.find((x) => x.toLowerCase() === v.trim().toLowerCase())
        : undefined;
      if (!encontrado) {
        errores.push(`${n} debe ser uno de: ${lista.join(', ')}`);
        return null;
      }
      return encontrado;
    },

    password(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      if (typeof v !== 'string' || v.length < 8 || v.length > 72) {
        errores.push(`${n} debe tener entre 8 y 72 caracteres`);
        return null;
      }
      return v;
    },

    // 0 o 1 (true/false tambien se aceptan)
    booleano(n, { obligatorio = false } = {}) {
      const v = b[n];
      if (vacio(v)) return falta(n, obligatorio);
      if (v === true || v === 1 || v === '1') return 1;
      if (v === false || v === 0 || v === '0') return 0;
      errores.push(`${n} debe ser true o false`);
      return null;
    }
  };
}

module.exports = { validador, hoyISO, fechaValida };
