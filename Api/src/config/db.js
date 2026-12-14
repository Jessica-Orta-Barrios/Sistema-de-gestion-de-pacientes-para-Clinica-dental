// Conexion a Oracle con un "pool" (varias conexiones listas para reutilizar).
// node-oracledb trabaja en modo Thin: no necesitas instalar Oracle Instant Client.
const oracledb = require('oracledb');

// Los resultados llegan como objetos: { NOMBRE: 'Ana', EDAD: 25 }
// OJO: Oracle devuelve los nombres de columna en MAYUSCULAS.
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

async function iniciarPool() {
  const esquema = process.env.DB_SCHEMA || '';
  if (!/^[A-Z][A-Z0-9_]*$/.test(esquema)) {
    throw new Error('DB_SCHEMA invalido en el archivo .env');
  }
  await oracledb.createPool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    connectString: process.env.DB_CONNECT,
    poolMin: 1,
    poolMax: 5
  });
  console.log('Pool de conexiones a Oracle listo');
}

// Ejecuta UNA sentencia SQL y hace COMMIT automatico.
//   sql   -> texto SQL con variables tipo :correo
//   binds -> objeto con los valores, ej. { correo: 'a@b.com' }
// SIEMPRE manda los datos del usuario en "binds"; nunca los pegues dentro del texto SQL
// (asi se evita la inyeccion SQL).
async function ejecutar(sql, binds = {}, opciones = {}) {
  let conn;
  try {
    conn = await oracledb.getConnection();
    // Las tablas son de ANTARE_OWNER; asi escribimos PACIENTE en vez de ANTARE_OWNER.PACIENTE
    await conn.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${process.env.DB_SCHEMA}`);
    return await conn.execute(sql, binds, { autoCommit: true, ...opciones });
  } finally {
    if (conn) await conn.close(); // devuelve la conexion al pool
  }
}

// Ejecuta VARIAS sentencias como una sola operacion: o se guardan todas (COMMIT)
// o, si algo falla, no se guarda ninguna (ROLLBACK).
//   await transaccion(async (conn) => {
//     await conn.execute('INSERT ...', { ... });
//     await conn.execute('UPDATE ...', { ... });
//   });
async function transaccion(trabajo) {
  let conn;
  try {
    conn = await oracledb.getConnection();
    await conn.execute(`ALTER SESSION SET CURRENT_SCHEMA = ${process.env.DB_SCHEMA}`);
    const resultado = await trabajo(conn); // dentro, conn.execute NO hace commit solo
    await conn.commit();
    return resultado;
  } catch (err) {
    if (conn) {
      try { await conn.rollback(); } catch (e) { /* ignorar */ }
    }
    throw err;
  } finally {
    if (conn) await conn.close();
  }
}

async function cerrarPool() {
  await oracledb.getPool().close(5);
}

module.exports = { iniciarPool, ejecutar, transaccion, cerrarPool };
