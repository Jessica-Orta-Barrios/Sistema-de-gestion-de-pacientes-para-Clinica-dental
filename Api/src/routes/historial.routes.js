// Historial clinico (un historial por paciente).
//   GET  /api/historial?idPaciente=&pagina=&limite=   (los 3 roles)
//   GET  /api/historial/:id                           (los 3 roles)
//   POST /api/historial                               (solo DENTISTA, de pacientes con cita con el)
//   PUT  /api/historial/:id                           (solo DENTISTA, de pacientes con cita con el)
// No hay DELETE: nadie tiene permiso de borrar historiales en la base de datos.
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError, ErrorNegocio } = require('../utils/errores');
const { camel, paginacion, paramEntero } = require('../utils/formato');
const { validador } = require('../utils/campos');
const { cedulaRestringida } = require('../utils/acceso');

const router = express.Router();
router.use(verificarToken);
router.param('id', paramEntero);

const TODOS = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];

const SELECT_HISTORIAL = `
  SELECT H.ID_HISTORIAL, H.ID_PACIENTE,
         TRIM(PA.NOMBRE || ' ' || PA.APELLIDO_P || ' ' || PA.APELLIDO_M) AS PACIENTE,
         H.DIAGNOSTICO, H.ALERGIAS, H.ENFERMEDADES,
         TO_CHAR(H.FECHA_APERTURA, 'YYYY-MM-DD') AS FECHA_APERTURA
    FROM HISTORIAL_CLINICO H
   INNER JOIN PACIENTE PA ON PA.ID_PACIENTE = H.ID_PACIENTE`;

async function historialPorId(id) {
  const r = await ejecutar(`${SELECT_HISTORIAL} WHERE H.ID_HISTORIAL = :id`, { id });
  return r.rows[0] ? camel(r.rows[0]) : null;
}

// El dentista solo escribe historiales de pacientes que tienen (o tuvieron) cita con el
async function verificarRelacion(req, idPaciente) {
  const cedula = cedulaRestringida(req);
  const r = await ejecutar(
    `SELECT COUNT(*) AS N FROM CITA WHERE ID_PACIENTE = :idPaciente AND CEDULA_DENTISTA = :cedula`,
    { idPaciente, cedula });
  if (r.rows[0].N === 0) {
    throw new ErrorNegocio('Solo puedes modificar el historial de pacientes que tienen cita contigo', 403);
  }
}

function leerHistorial(body) {
  const v = validador(body);
  return {
    v,
    datos: {
      diagnostico: v.texto('diagnostico', { obligatorio: true, max: 250 }),
      alergias: v.texto('alergias', { max: 200 }),
      enfermedades: v.texto('enfermedades', { max: 200 })
    }
  };
}

router.get('/', permitir(...TODOS), async (req, res) => {
  try {
    const v = validador(req.query);
    const idPaciente = v.entero('idPaciente');
    if (v.errores.length) return res.status(400).json({ error: 'Parametros invalidos', detalles: v.errores });
    const donde = idPaciente ? 'WHERE H.ID_PACIENTE = :idPaciente' : '';
    const binds = idPaciente ? { idPaciente } : {};
    const { pagina, limite, salto } = paginacion(req.query);
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM HISTORIAL_CLINICO H ${donde}`, binds);
    const r = await ejecutar(
      `${SELECT_HISTORIAL} ${donde}
        ORDER BY H.ID_HISTORIAL DESC
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite });
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(camel) });
  } catch (err) {
    responderError(res, err, 'listar historiales');
  }
});

router.get('/:id', permitir(...TODOS), async (req, res) => {
  try {
    const h = await historialPorId(Number(req.params.id));
    if (!h) return res.status(404).json({ error: 'Historial no encontrado' });
    res.json(h);
  } catch (err) {
    responderError(res, err, 'obtener historial');
  }
});

// body: { "idPaciente": 4, "diagnostico": "...", "alergias": "Ninguna", "enfermedades": "Ninguna" }
router.post('/', permitir('DENTISTA'), async (req, res) => {
  const { v, datos } = leerHistorial(req.body);
  const idPaciente = v.entero('idPaciente', { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    await verificarRelacion(req, idPaciente);
    const existe = await ejecutar(
      `SELECT ID_HISTORIAL FROM HISTORIAL_CLINICO WHERE ID_PACIENTE = :idPaciente`, { idPaciente });
    if (existe.rows.length) {
      throw new ErrorNegocio(`El paciente ya tiene historial (id ${existe.rows[0].ID_HISTORIAL}); modificalo con PUT`, 409);
    }
    const r = await ejecutar(
      `INSERT INTO HISTORIAL_CLINICO (DIAGNOSTICO, ALERGIAS, ENFERMEDADES, FECHA_APERTURA, ID_PACIENTE)
       VALUES (:diagnostico, :alergias, :enfermedades, SYSDATE, :idPaciente)
       RETURNING ID_HISTORIAL INTO :id`,
      { ...datos, idPaciente, id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
    res.status(201).json(await historialPorId(r.outBinds.id[0]));
  } catch (err) {
    responderError(res, err, 'crear historial');
  }
});

router.put('/:id', permitir('DENTISTA'), async (req, res) => {
  const id = Number(req.params.id);
  const { v, datos } = leerHistorial(req.body);
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const actual = await historialPorId(id);
    if (!actual) return res.status(404).json({ error: 'Historial no encontrado' });
    await verificarRelacion(req, actual.idPaciente);
    await ejecutar(
      `UPDATE HISTORIAL_CLINICO SET DIAGNOSTICO = :diagnostico, ALERGIAS = :alergias, ENFERMEDADES = :enfermedades
        WHERE ID_HISTORIAL = :id`,
      { ...datos, id });
    res.json(await historialPorId(id));
  } catch (err) {
    responderError(res, err, 'modificar historial');
  }
});

module.exports = router;
