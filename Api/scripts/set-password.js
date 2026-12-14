// Asigna la contrasena real (con bcrypt) a un usuario de la tabla USUARIO.
// Uso:  node scripts/set-password.js correo@antare.com "MiClaveSegura123"
// Tambien desbloquea la cuenta (ACTIVO = 1, INTENTOS_FALLIDOS = 0).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const { iniciarPool, ejecutar, cerrarPool } = require('../src/config/db');

async function main() {
  const [correo, password] = process.argv.slice(2);
  if (!correo || !password) {
    console.log('Uso: node scripts/set-password.js correo "contrasena"');
    process.exit(1);
  }
  if (password.length < 8) {
    console.log('La contrasena debe tener al menos 8 caracteres');
    process.exit(1);
  }

  await iniciarPool();
  const hash = await bcrypt.hash(password, 10); // 10 = costo del algoritmo
  const r = await ejecutar(
    `UPDATE USUARIO
        SET PASSWORD_HASH = :hash, INTENTOS_FALLIDOS = 0, ACTIVO = 1
      WHERE LOWER(CORREO_ELECTRONICO) = :correo`,
    { hash, correo: correo.trim().toLowerCase() }
  );
  console.log(r.rowsAffected ? `Contrasena actualizada para ${correo}` : `No existe el usuario ${correo}`);
  await cerrarPool();
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
