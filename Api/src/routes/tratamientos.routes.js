// Catalogo de tratamientos.
//   GET    /api/tratamientos?buscar=&pagina=&limite=   (los 3 roles)
//   GET    /api/tratamientos/:id                       (los 3 roles)
//   POST   /api/tratamientos                           (ADMINISTRADOR)
//   PUT    /api/tratamientos/:id                       (ADMINISTRADOR)
//   DELETE /api/tratamientos/:id                       (ADMINISTRADOR)
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError } = require('../utils/errores');
const { paginacion, paramEntero } = require('../utils/formato');
const { validador } = require('../utils/campos');

const router = express.Router();
router.use(verificarToken);
router.param('id', paramEntero);

const TODOS = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];
const CAMPOS = `ID_TRATAMIENTO, TIPO_TRATAMIENTO, DESCRIPCION, CASO, COSTO`;

const aTratamiento = (f) => ({
  id: f.ID_TRATAMIENTO,
  tipoTratamiento: f.TIPO_TRATAMIENTO,
  descripcion: f.DESCRIPCION,
  caso: f.CASO,
  costo: f.COSTO
});

async function buscarPorId(id) {
  const r = await ejecutar(`SELECT ${CAMPOS} FROM TRATAMIENTO WHERE ID_TRATAMIENTO = :id`, { id });
  return r.rows[0] ? aTratamiento(r.rows[0]) : null;
}

function leerTratamiento(body) {
  const v = validador(body);
  const datos = {
    tipoTratamiento: v.texto('tipoTratamiento', { obligatorio: true, max: 50 }),
    descripcion: v.texto('descripcion', { max: 200 }),
    caso: v.texto('caso', { max: 150 }),
    costo: v.numero('costo', { obligatorio: true })
  };
  return { errores: v.errores, datos };
}

router.get('/', permitir(...TODOS), async (req, res) => {
  try {
    const buscar = String(req.query.buscar || '').trim();
    const { pagina, limite, salto } = paginacion(req.query, 50);
    let filtro = '';
    const binds = {};
    if (buscar) {
      filtro = `WHERE UPPER(TIPO_TRATAMIENTO || ' ' || DESCRIPCION || ' ' || CASO) LIKE UPPER(:buscar)`;
      binds.buscar = `%${buscar}%`;
    }
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM TRATAMIENTO ${filtro}`, binds);
    const r = await ejecutar(
      `SELECT ${CAMPOS} FROM TRATAMIENTO ${filtro}
        ORDER BY TIPO_TRATAMIENTO, ID_TRATAMIENTO
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite });
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(aTratamiento) });
  } catch (err) {
    responderError(res, err, 'listar tratamientos');
  }
});

router.get('/:id', permitir(...TODOS), async (req, res) => {
  try {
    const t = await buscarPorId(Number(req.params.id));
    if (!t) return res.status(404).json({ error: 'Tratamiento no encontrado' });
    res.json(t);
  } catch (err) {
    responderError(res, err, 'obtener tratamiento');
  }
});

router.post('/', permitir('ADMINISTRADOR'), async (req, res) => {
  const { errores, datos } = leerTratamiento(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `INSERT INTO TRATAMIENTO (TIPO_TRATAMIENTO, DESCRIPCION, CASO, COSTO)
       VALUES (:tipo, :descripcion, :caso, :costo)
       RETURNING ID_TRATAMIENTO INTO :id`,
      { tipo: datos.tipoTratamiento, descripcion: datos.descripcion, caso: datos.caso, costo: datos.costo,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
    res.status(201).json(await buscarPorId(r.outBinds.id[0]));
  } catch (err) {
    responderError(res, err, 'crear tratamiento');
  }
});

router.put('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  const id = Number(req.params.id);
  const { errores, datos } = leerTratamiento(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `UPDATE TRATAMIENTO
          SET TIPO_TRATAMIENTO = :tipo, DESCRIPCION = :descripcion, CASO = :caso, COSTO = :costo
        WHERE ID_TRATAMIENTO = :id`,
      { tipo: datos.tipoTratamiento, descripcion: datos.descripcion, caso: datos.caso, costo: datos.costo, id });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Tratamiento no encontrado' });
    res.json(await buscarPorId(id));
  } catch (err) {
    responderError(res, err, 'modificar tratamiento');
  }
});

router.delete('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  try {
    const r = await ejecutar(`DELETE FROM TRATAMIENTO WHERE ID_TRATAMIENTO = :id`, { id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Tratamiento no encontrado' });
    res.json({ mensaje: 'Tratamiento eliminado' });
  } catch (err) {
    responderError(res, err, 'eliminar tratamiento');
  }
});

module.exports = router;
