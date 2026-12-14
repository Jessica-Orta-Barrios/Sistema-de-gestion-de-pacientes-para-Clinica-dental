// Recepcionistas (todo el modulo es solo para el ADMINISTRADOR).
//   GET    /api/recepcionistas?buscar=
//   GET    /api/recepcionistas/:id
//   POST   /api/recepcionistas
//   PUT    /api/recepcionistas/:id
//   DELETE /api/recepcionistas/:id     (falla si tiene citas o cuenta de usuario)
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError } = require('../utils/errores');
const { paginacion, paramEntero } = require('../utils/formato');
const { validador } = require('../utils/campos');

const router = express.Router();
router.use(verificarToken, permitir('ADMINISTRADOR'));
router.param('id', paramEntero);

const CAMPOS = `ID_RECEPCIONISTA, NOMBRE, APELLIDO_PATERNO, APELLIDO_MATERNO, TELEFONO, CORREO_ELECTRONICO,
       DOMICILIO, TO_CHAR(FECHA_INICIO_TRABAJO, 'YYYY-MM-DD') AS FECHA_INICIO_TRABAJO, HORARIO_TRABAJO`;

const aRecepcionista = (f) => ({
  id: f.ID_RECEPCIONISTA,
  nombre: f.NOMBRE,
  apellidoPaterno: f.APELLIDO_PATERNO,
  apellidoMaterno: f.APELLIDO_MATERNO,
  telefono: f.TELEFONO,
  correo: f.CORREO_ELECTRONICO,
  domicilio: f.DOMICILIO,
  fechaInicioTrabajo: f.FECHA_INICIO_TRABAJO,
  horarioTrabajo: f.HORARIO_TRABAJO
});

async function buscarPorId(id) {
  const r = await ejecutar(`SELECT ${CAMPOS} FROM RECEPCIONISTA WHERE ID_RECEPCIONISTA = :id`, { id });
  return r.rows[0] ? aRecepcionista(r.rows[0]) : null;
}

function leerRecepcionista(body) {
  const v = validador(body);
  const datos = {
    nombre: v.texto('nombre', { obligatorio: true, max: 40 }),
    apellidoPaterno: v.texto('apellidoPaterno', { obligatorio: true, max: 40 }),
    apellidoMaterno: v.texto('apellidoMaterno', { max: 40 }),
    telefono: v.telefono('telefono'),
    correo: v.correo('correo', { obligatorio: true }),
    domicilio: v.texto('domicilio', { max: 100 }),
    fechaInicioTrabajo: v.fecha('fechaInicioTrabajo'),
    horarioTrabajo: v.texto('horarioTrabajo', { max: 50 })
  };
  return { errores: v.errores, datos };
}

const bindsDe = (d) => ({
  nombre: d.nombre, apPaterno: d.apellidoPaterno, apMaterno: d.apellidoMaterno, telefono: d.telefono,
  correo: d.correo, domicilio: d.domicilio, fechaInicio: d.fechaInicioTrabajo, horario: d.horarioTrabajo
});

router.get('/', async (req, res) => {
  try {
    const buscar = String(req.query.buscar || '').trim();
    const { pagina, limite, salto } = paginacion(req.query, 50);
    let filtro = '';
    const binds = {};
    if (buscar) {
      filtro = `WHERE UPPER(NOMBRE || ' ' || APELLIDO_PATERNO || ' ' || APELLIDO_MATERNO || ' ' || CORREO_ELECTRONICO) LIKE UPPER(:buscar)`;
      binds.buscar = `%${buscar}%`;
    }
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM RECEPCIONISTA ${filtro}`, binds);
    const r = await ejecutar(
      `SELECT ${CAMPOS} FROM RECEPCIONISTA ${filtro}
        ORDER BY APELLIDO_PATERNO, NOMBRE, ID_RECEPCIONISTA
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite });
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(aRecepcionista) });
  } catch (err) {
    responderError(res, err, 'listar recepcionistas');
  }
});

router.get('/:id', async (req, res) => {
  try {
    const r = await buscarPorId(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'Recepcionista no encontrada' });
    res.json(r);
  } catch (err) {
    responderError(res, err, 'obtener recepcionista');
  }
});

router.post('/', async (req, res) => {
  const { errores, datos } = leerRecepcionista(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `INSERT INTO RECEPCIONISTA (NOMBRE, APELLIDO_PATERNO, APELLIDO_MATERNO, TELEFONO, CORREO_ELECTRONICO,
                                  DOMICILIO, FECHA_INICIO_TRABAJO, HORARIO_TRABAJO)
       VALUES (:nombre, :apPaterno, :apMaterno, :telefono, :correo, :domicilio,
               TO_DATE(:fechaInicio, 'YYYY-MM-DD'), :horario)
       RETURNING ID_RECEPCIONISTA INTO :id`,
      { ...bindsDe(datos), id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
    res.status(201).json(await buscarPorId(r.outBinds.id[0]));
  } catch (err) {
    responderError(res, err, 'crear recepcionista');
  }
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { errores, datos } = leerRecepcionista(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `UPDATE RECEPCIONISTA
          SET NOMBRE = :nombre, APELLIDO_PATERNO = :apPaterno, APELLIDO_MATERNO = :apMaterno,
              TELEFONO = :telefono, CORREO_ELECTRONICO = :correo, DOMICILIO = :domicilio,
              FECHA_INICIO_TRABAJO = TO_DATE(:fechaInicio, 'YYYY-MM-DD'), HORARIO_TRABAJO = :horario
        WHERE ID_RECEPCIONISTA = :id`,
      { ...bindsDe(datos), id });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Recepcionista no encontrada' });
    res.json(await buscarPorId(id));
  } catch (err) {
    responderError(res, err, 'modificar recepcionista');
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const r = await ejecutar(`DELETE FROM RECEPCIONISTA WHERE ID_RECEPCIONISTA = :id`, { id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Recepcionista no encontrada' });
    res.json({ mensaje: 'Recepcionista eliminada' });
  } catch (err) {
    responderError(res, err, 'eliminar recepcionista');
  }
});

module.exports = router;
