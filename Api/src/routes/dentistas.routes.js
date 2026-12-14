// Dentistas.
//   GET    /api/dentistas?buscar=     (los 3 roles: se usa para elegir dentista al agendar)
//   GET    /api/dentistas/:cedula     (los 3 roles)
//   POST   /api/dentistas             (ADMINISTRADOR)
//   PUT    /api/dentistas/:cedula     (ADMINISTRADOR; la cedula no se puede cambiar)
//   DELETE /api/dentistas/:cedula     (ADMINISTRADOR; falla si tiene citas o cuenta de usuario)
const express = require('express');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError } = require('../utils/errores');
const { paginacion, paramCedula } = require('../utils/formato');
const { validador } = require('../utils/campos');

const router = express.Router();
router.use(verificarToken);
router.param('cedula', paramCedula);

const TODOS = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];
const CAMPOS = `CEDULA_DENTISTA, ESPECIALIDAD, NOMBRE, APELLIDO_PAT, APELLIDO_MAT, CORREO_ELECTRONICO, TELEFONO`;

const aDentista = (f) => ({
  cedula: f.CEDULA_DENTISTA,
  especialidad: f.ESPECIALIDAD,
  nombre: f.NOMBRE,
  apellidoPaterno: f.APELLIDO_PAT,
  apellidoMaterno: f.APELLIDO_MAT,
  correo: f.CORREO_ELECTRONICO,
  telefono: f.TELEFONO
});

async function buscarPorCedula(cedula) {
  const r = await ejecutar(`SELECT ${CAMPOS} FROM DENTISTA WHERE CEDULA_DENTISTA = :cedula`, { cedula });
  return r.rows[0] ? aDentista(r.rows[0]) : null;
}

function leerDentista(body, cedulaFija) {
  const v = validador(body);
  const datos = {
    cedula: cedulaFija || v.texto('cedula', { obligatorio: true, max: 18 }),
    especialidad: v.texto('especialidad', { max: 50 }),
    nombre: v.texto('nombre', { obligatorio: true, max: 40 }),
    apellidoPaterno: v.texto('apellidoPaterno', { obligatorio: true, max: 40 }),
    apellidoMaterno: v.texto('apellidoMaterno', { obligatorio: true, max: 40 }),
    correo: v.correo('correo', { obligatorio: true }),
    telefono: v.telefono('telefono')
  };
  if (datos.cedula && !/^[A-Za-z0-9-]+$/.test(datos.cedula)) {
    v.errores.push('cedula solo admite letras, numeros y guion');
  }
  return { errores: v.errores, datos };
}

router.get('/', permitir(...TODOS), async (req, res) => {
  try {
    const buscar = String(req.query.buscar || '').trim();
    const { pagina, limite, salto } = paginacion(req.query, 50);
    let filtro = '';
    const binds = {};
    if (buscar) {
      filtro = `WHERE UPPER(NOMBRE || ' ' || APELLIDO_PAT || ' ' || APELLIDO_MAT || ' ' || ESPECIALIDAD || ' ' || CEDULA_DENTISTA) LIKE UPPER(:buscar)`;
      binds.buscar = `%${buscar}%`;
    }
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM DENTISTA ${filtro}`, binds);
    const r = await ejecutar(
      `SELECT ${CAMPOS} FROM DENTISTA ${filtro}
        ORDER BY APELLIDO_PAT, APELLIDO_MAT, NOMBRE
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite });
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(aDentista) });
  } catch (err) {
    responderError(res, err, 'listar dentistas');
  }
});

router.get('/:cedula', permitir(...TODOS), async (req, res) => {
  try {
    const d = await buscarPorCedula(req.params.cedula);
    if (!d) return res.status(404).json({ error: 'Dentista no encontrado' });
    res.json(d);
  } catch (err) {
    responderError(res, err, 'obtener dentista');
  }
});

router.post('/', permitir('ADMINISTRADOR'), async (req, res) => {
  const { errores, datos } = leerDentista(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    await ejecutar(
      `INSERT INTO DENTISTA (CEDULA_DENTISTA, ESPECIALIDAD, NOMBRE, APELLIDO_PAT, APELLIDO_MAT, CORREO_ELECTRONICO, TELEFONO)
       VALUES (:cedula, :especialidad, :nombre, :apPaterno, :apMaterno, :correo, :telefono)`,
      { cedula: datos.cedula, especialidad: datos.especialidad, nombre: datos.nombre,
        apPaterno: datos.apellidoPaterno, apMaterno: datos.apellidoMaterno,
        correo: datos.correo, telefono: datos.telefono });
    res.status(201).json(await buscarPorCedula(datos.cedula));
  } catch (err) {
    responderError(res, err, 'crear dentista');
  }
});

router.put('/:cedula', permitir('ADMINISTRADOR'), async (req, res) => {
  const cedula = req.params.cedula;
  const { errores, datos } = leerDentista(req.body, cedula);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `UPDATE DENTISTA
          SET ESPECIALIDAD = :especialidad, NOMBRE = :nombre, APELLIDO_PAT = :apPaterno,
              APELLIDO_MAT = :apMaterno, CORREO_ELECTRONICO = :correo, TELEFONO = :telefono
        WHERE CEDULA_DENTISTA = :cedula`,
      { especialidad: datos.especialidad, nombre: datos.nombre, apPaterno: datos.apellidoPaterno,
        apMaterno: datos.apellidoMaterno, correo: datos.correo, telefono: datos.telefono, cedula });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Dentista no encontrado' });
    res.json(await buscarPorCedula(cedula));
  } catch (err) {
    responderError(res, err, 'modificar dentista');
  }
});

router.delete('/:cedula', permitir('ADMINISTRADOR'), async (req, res) => {
  try {
    const r = await ejecutar(`DELETE FROM DENTISTA WHERE CEDULA_DENTISTA = :cedula`, { cedula: req.params.cedula });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Dentista no encontrado' });
    res.json({ mensaje: 'Dentista eliminado' });
  } catch (err) {
    responderError(res, err, 'eliminar dentista');
  }
});

module.exports = router;
