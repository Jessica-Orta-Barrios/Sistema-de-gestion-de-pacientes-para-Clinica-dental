// Cuentas de acceso al sistema (todo el modulo es solo para el ADMINISTRADOR).
//   GET    /api/usuarios
//   GET    /api/usuarios/:id
//   POST   /api/usuarios                     crea la cuenta (la contrasena se guarda con bcrypt)
//   PUT    /api/usuarios/:id                 cambia correo / rol / persona asociada
//   PATCH  /api/usuarios/:id/activo          { "activo": true|false }  bloquear o desbloquear
//   PATCH  /api/usuarios/:id/password        { "password": "..." }     restablecer contrasena
//   DELETE /api/usuarios/:id
// Reglas: ADMINISTRADOR sin persona asociada; DENTISTA con cedulaDentista; RECEPCIONISTA con idRecepcionista.
// El administrador no puede bloquear, borrar ni cambiar el rol de su propia cuenta.
// Un cambio de rol o un bloqueo se nota cuando la persona inicia sesion de nuevo (el token ya emitido sigue
// valido hasta que venza, 8 horas por defecto).
const express = require('express');
const bcrypt = require('bcryptjs');
const oracledb = require('oracledb');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError, ErrorNegocio } = require('../utils/errores');
const { paginacion, paramEntero } = require('../utils/formato');
const { validador } = require('../utils/campos');

const router = express.Router();
router.use(verificarToken, permitir('ADMINISTRADOR'));
router.param('id', paramEntero);

const ROLES = ['ADMINISTRADOR', 'DENTISTA', 'RECEPCIONISTA'];

// Nunca se devuelve PASSWORD_HASH
const SELECT_USUARIO = `
  SELECT U.ID_USUARIO, U.CORREO_ELECTRONICO, U.ROL, U.ACTIVO, U.INTENTOS_FALLIDOS,
         TO_CHAR(U.FECHA_CREACION, 'YYYY-MM-DD HH24:MI') AS FECHA_CREACION,
         TO_CHAR(U.ULTIMO_ACCESO, 'YYYY-MM-DD HH24:MI') AS ULTIMO_ACCESO,
         U.CEDULA_DENTISTA, U.ID_RECEPCIONISTA,
         CASE WHEN U.CEDULA_DENTISTA IS NOT NULL THEN TRIM(D.NOMBRE || ' ' || D.APELLIDO_PAT)
              WHEN U.ID_RECEPCIONISTA IS NOT NULL THEN TRIM(R.NOMBRE || ' ' || R.APELLIDO_PATERNO)
              ELSE 'Administrador' END AS PERSONA
    FROM USUARIO U
    LEFT JOIN DENTISTA D ON D.CEDULA_DENTISTA = U.CEDULA_DENTISTA
    LEFT JOIN RECEPCIONISTA R ON R.ID_RECEPCIONISTA = U.ID_RECEPCIONISTA`;

const aUsuario = (f) => ({
  id: f.ID_USUARIO,
  correo: f.CORREO_ELECTRONICO,
  rol: f.ROL,
  activo: f.ACTIVO === 1,
  intentosFallidos: f.INTENTOS_FALLIDOS,
  fechaCreacion: f.FECHA_CREACION,
  ultimoAcceso: f.ULTIMO_ACCESO,
  cedulaDentista: f.CEDULA_DENTISTA,
  idRecepcionista: f.ID_RECEPCIONISTA,
  persona: f.PERSONA
});

async function buscarPorId(id) {
  const r = await ejecutar(`${SELECT_USUARIO} WHERE U.ID_USUARIO = :id`, { id });
  return r.rows[0] ? aUsuario(r.rows[0]) : null;
}

// Valida rol + persona asociada (la base lo exige con CK_USUARIO_ROL_PERSONA; aqui se avisa mejor)
function leerCuenta(v) {
  const correo = v.correo('correo', { obligatorio: true });
  const rol = v.opcion('rol', ROLES, { obligatorio: true });
  const cedulaDentista = v.texto('cedulaDentista', { max: 18 });
  const idRecepcionista = v.entero('idRecepcionista');
  if (rol === 'ADMINISTRADOR' && (cedulaDentista || idRecepcionista)) {
    v.errores.push('un ADMINISTRADOR no se asocia a un dentista ni a una recepcionista');
  }
  if (rol === 'DENTISTA' && (!cedulaDentista || idRecepcionista)) {
    v.errores.push('un DENTISTA requiere cedulaDentista (y no idRecepcionista)');
  }
  if (rol === 'RECEPCIONISTA' && (!idRecepcionista || cedulaDentista)) {
    v.errores.push('una RECEPCIONISTA requiere idRecepcionista (y no cedulaDentista)');
  }
  return { correo, rol, cedulaDentista, idRecepcionista };
}

function noEsUnoMismo(req) {
  if (Number(req.params.id) === req.usuario.id) {
    throw new ErrorNegocio('No puedes hacer esto con tu propia cuenta', 400);
  }
}

router.get('/', async (req, res) => {
  try {
    const { pagina, limite, salto } = paginacion(req.query, 50);
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM USUARIO`);
    const r = await ejecutar(
      `${SELECT_USUARIO} ORDER BY U.ID_USUARIO OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { salto, limite });
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(aUsuario) });
  } catch (err) {
    responderError(res, err, 'listar usuarios');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const u = await buscarPorId(Number(req.params.id));
    if (!u) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(u);
  } catch (err) {
    responderError(res, err, 'obtener usuario');
  }
});

router.post('/', async (req, res) => {
  const v = validador(req.body);
  const cuenta = leerCuenta(v);
  const password = v.password('password', { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await ejecutar(
      `INSERT INTO USUARIO (CORREO_ELECTRONICO, PASSWORD_HASH, ROL, ACTIVO, INTENTOS_FALLIDOS, FECHA_CREACION,
                            ULTIMO_ACCESO, CEDULA_DENTISTA, ID_RECEPCIONISTA)
       VALUES (:correo, :hash, :rol, 1, 0, SYSDATE, NULL, :cedula, :idRecep)
       RETURNING ID_USUARIO INTO :id`,
      { correo: cuenta.correo, hash, rol: cuenta.rol, cedula: cuenta.cedulaDentista, idRecep: cuenta.idRecepcionista,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
    res.status(201).json(await buscarPorId(r.outBinds.id[0]));
  } catch (err) {
    responderError(res, err, 'crear usuario');
  }
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const v = validador(req.body);
  const cuenta = leerCuenta(v);
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    if (id === req.usuario.id) {
      const yo = await buscarPorId(id);
      if (yo && yo.rol !== cuenta.rol) throw new ErrorNegocio('No puedes cambiar el rol de tu propia cuenta', 400);
    }
    const r = await ejecutar(
      `UPDATE USUARIO
          SET CORREO_ELECTRONICO = :correo, ROL = :rol, CEDULA_DENTISTA = :cedula, ID_RECEPCIONISTA = :idRecep
        WHERE ID_USUARIO = :id`,
      { correo: cuenta.correo, rol: cuenta.rol, cedula: cuenta.cedulaDentista, idRecep: cuenta.idRecepcionista, id });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(await buscarPorId(id));
  } catch (err) {
    responderError(res, err, 'modificar usuario');
  }
});

// Desbloquear (activo = true) tambien reinicia los intentos fallidos
router.patch('/:id/activo', async (req, res) => {
  const v = validador(req.body);
  const activo = v.booleano('activo', { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    if (activo === 0) noEsUnoMismo(req);
    const r = await ejecutar(
      `UPDATE USUARIO
          SET ACTIVO = :activo, INTENTOS_FALLIDOS = CASE WHEN :activo2 = 1 THEN 0 ELSE INTENTOS_FALLIDOS END
        WHERE ID_USUARIO = :id`,
      { activo, activo2: activo, id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json(await buscarPorId(Number(req.params.id)));
  } catch (err) {
    responderError(res, err, 'bloquear o desbloquear usuario');
  }
});

router.patch('/:id/password', async (req, res) => {
  const v = validador(req.body);
  const password = v.password('password', { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await ejecutar(
      `UPDATE USUARIO SET PASSWORD_HASH = :hash, INTENTOS_FALLIDOS = 0 WHERE ID_USUARIO = :id`,
      { hash, id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ mensaje: 'Contrasena actualizada' });
  } catch (err) {
    responderError(res, err, 'restablecer contrasena');
  }
});

router.delete('/:id', async (req, res) => {
  try {
    noEsUnoMismo(req);
    const r = await ejecutar(`DELETE FROM USUARIO WHERE ID_USUARIO = :id`, { id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Usuario no encontrado' });
    res.json({ mensaje: 'Usuario eliminado' });
  } catch (err) {
    responderError(res, err, 'eliminar usuario');
  }
});

module.exports = router;
