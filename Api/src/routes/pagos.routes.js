// Modulo de pagos.
//   GET    /api/pagos?idCita=&idPaciente=&desde=&hasta=&metodoPago=   (los 3 roles; el DENTISTA solo ve los de sus citas)
//   GET    /api/pagos/:id                                             (los 3 roles)
//   POST   /api/pagos                                                 (ADMINISTRADOR, RECEPCIONISTA)
//   PUT    /api/pagos/:id        solo metodoPago y concepto           (ADMINISTRADOR)
//   DELETE /api/pagos/:id                                             (ADMINISTRADOR)
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar, transaccion } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError, ErrorNegocio } = require('../utils/errores');
const { camel, dinero, paginacion, paramEntero } = require('../utils/formato');
const { validador } = require('../utils/campos');
const { cedulaRestringida } = require('../utils/acceso');

const router = express.Router();
router.use(verificarToken);
router.param('id', paramEntero);

const TODOS = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];
const METODOS = ['Efectivo', 'Tarjeta', 'Transferencia'];

const SELECT_PAGO = `
  SELECT P.ID_PAGO, P.ID_CITA, P.METODO_PAGO, P.CANTIDAD, P.CONCEPTO,
         TO_CHAR(P.FECHA_PAGO, 'YYYY-MM-DD') AS FECHA_PAGO,
         C.ID_PACIENTE, TRIM(PA.NOMBRE || ' ' || PA.APELLIDO_P || ' ' || PA.APELLIDO_M) AS PACIENTE
    FROM PAGO P
   INNER JOIN CITA C ON C.ID_CITA = P.ID_CITA
   INNER JOIN PACIENTE PA ON PA.ID_PACIENTE = C.ID_PACIENTE`;

// ---------- LISTAR ----------
router.get('/', permitir(...TODOS), async (req, res) => {
  try {
    const v = validador(req.query);
    const idCita = v.entero('idCita');
    const idPaciente = v.entero('idPaciente');
    const fDesde = v.fecha('desde');
    const fHasta = v.fecha('hasta');
    const metodo = v.opcion('metodoPago', METODOS);
    if (v.errores.length) return res.status(400).json({ error: 'Parametros invalidos', detalles: v.errores });

    const filtros = [];
    const binds = {};
    if (idCita) { filtros.push('P.ID_CITA = :idCita'); binds.idCita = idCita; }
    if (idPaciente) { filtros.push('C.ID_PACIENTE = :idPaciente'); binds.idPaciente = idPaciente; }
    if (fDesde) { filtros.push(`P.FECHA_PAGO >= TO_DATE(:fDesde, 'YYYY-MM-DD')`); binds.fDesde = fDesde; }
    if (fHasta) { filtros.push(`P.FECHA_PAGO < TO_DATE(:fHasta, 'YYYY-MM-DD') + 1`); binds.fHasta = fHasta; }
    if (metodo) { filtros.push('P.METODO_PAGO = :metodo'); binds.metodo = metodo; }
    const propia = cedulaRestringida(req);
    if (propia) { filtros.push('C.CEDULA_DENTISTA = :cedula'); binds.cedula = propia; }
    const donde = filtros.length ? 'WHERE ' + filtros.join(' AND ') : '';

    const { pagina, limite, salto } = paginacion(req.query);
    const resumen = await ejecutar(
      `SELECT COUNT(*) AS TOTAL, NVL(SUM(P.CANTIDAD), 0) AS SUMA
         FROM PAGO P INNER JOIN CITA C ON C.ID_CITA = P.ID_CITA ${donde}`, binds);
    const r = await ejecutar(
      `${SELECT_PAGO} ${donde}
        ORDER BY P.ID_PAGO DESC
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite });
    res.json({
      total: resumen.rows[0].TOTAL,
      sumaCantidades: dinero(resumen.rows[0].SUMA), // suma de TODOS los pagos que cumplen el filtro
      pagina, limite,
      datos: r.rows.map(camel)
    });
  } catch (err) {
    responderError(res, err, 'listar pagos');
  }
});

async function pagoPorId(id, req) {
  const propia = cedulaRestringida(req);
  const binds = { id };
  let extra = '';
  if (propia) { extra = ' AND C.CEDULA_DENTISTA = :cedula'; binds.cedula = propia; }
  const r = await ejecutar(`${SELECT_PAGO} WHERE P.ID_PAGO = :id${extra}`, binds);
  return r.rows[0] ? camel(r.rows[0]) : null;
}

router.get('/:id', permitir(...TODOS), async (req, res) => {
  try {
    const pago = await pagoPorId(Number(req.params.id), req);
    if (!pago) return res.status(404).json({ error: 'Pago no encontrado' });
    res.json(pago);
  } catch (err) {
    responderError(res, err, 'obtener pago');
  }
});

// ---------- REGISTRAR ----------
// body: { "idCita": 1, "metodoPago": "Efectivo", "cantidad": 300, "concepto": "Anticipo" }
// Se valida que el pago no supere el saldo pendiente de la cita (tratamientos - pagos).
router.post('/', permitir('ADMINISTRADOR', 'RECEPCIONISTA'), async (req, res) => {
  const v = validador(req.body);
  const idCita = v.entero('idCita', { obligatorio: true });
  const metodoPago = v.opcion('metodoPago', METODOS, { obligatorio: true });
  const cantidad = v.numero('cantidad', { obligatorio: true, min: 0.01 });
  const concepto = v.texto('concepto', { max: 100 });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });

  try {
    const idPago = await transaccion(async (conn) => {
      // FOR UPDATE bloquea la cita: dos pagos simultaneos no pueden pasarse del saldo
      const c = await conn.execute(`SELECT ESTADO FROM CITA WHERE ID_CITA = :id FOR UPDATE`, { id: idCita });
      if (!c.rows.length) throw new ErrorNegocio('La cita no existe', 404);
      if (c.rows[0].ESTADO === 'CANCELADA') {
        throw new ErrorNegocio('No se pueden registrar pagos de una cita cancelada', 409);
      }
      const t = await conn.execute(
        `SELECT NVL(SUM(COSTO_APLICADO), 0) AS TOTAL FROM CITA_TRATAMIENTO WHERE ID_CITA = :id`, { id: idCita });
      const p = await conn.execute(
        `SELECT NVL(SUM(CANTIDAD), 0) AS PAGADO FROM PAGO WHERE ID_CITA = :id`, { id: idCita });
      const saldo = dinero(t.rows[0].TOTAL - p.rows[0].PAGADO);
      if (cantidad > saldo) {
        throw new ErrorNegocio(`El pago ($${cantidad}) excede el saldo pendiente de la cita ($${saldo})`, 409);
      }
      const ins = await conn.execute(
        `INSERT INTO PAGO (METODO_PAGO, CANTIDAD, CONCEPTO, FECHA_PAGO, ID_CITA)
         VALUES (:metodo, :cantidad, :concepto, SYSDATE, :idCita)
         RETURNING ID_PAGO INTO :id`,
        { metodo: metodoPago, cantidad, concepto, idCita,
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER } });
      return ins.outBinds.id[0];
    });
    res.status(201).json(await pagoPorId(idPago, req));
  } catch (err) {
    responderError(res, err, 'registrar pago');
  }
});

// ---------- CORREGIR METODO / CONCEPTO ----------
// Para cambiar la cantidad: eliminar el pago y registrarlo de nuevo.
router.put('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  const id = Number(req.params.id);
  const v = validador(req.body);
  const metodoPago = v.opcion('metodoPago', METODOS, { obligatorio: true });
  const concepto = v.texto('concepto', { max: 100 });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const r = await ejecutar(
      `UPDATE PAGO SET METODO_PAGO = :metodo, CONCEPTO = :concepto WHERE ID_PAGO = :id`,
      { metodo: metodoPago, concepto, id });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Pago no encontrado' });
    res.json(await pagoPorId(id, req));
  } catch (err) {
    responderError(res, err, 'modificar pago');
  }
});

router.delete('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  try {
    const r = await ejecutar(`DELETE FROM PAGO WHERE ID_PAGO = :id`, { id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Pago no encontrado' });
    res.json({ mensaje: 'Pago eliminado' });
  } catch (err) {
    responderError(res, err, 'eliminar pago');
  }
});

module.exports = router;
