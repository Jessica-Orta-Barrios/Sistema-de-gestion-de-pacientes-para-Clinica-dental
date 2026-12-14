// Reportes (solo ADMINISTRADOR). Todos son de lectura.
//   GET /api/reportes/resumen
//   GET /api/reportes/citas-por-estado?desde=&hasta=
//   GET /api/reportes/ingresos?desde=&hasta=
//   GET /api/reportes/tratamientos
//   GET /api/reportes/saldos-pendientes
const express = require('express');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError } = require('../utils/errores');
const { camel, dinero } = require('../utils/formato');
const { validador } = require('../utils/campos');

const router = express.Router();
router.use(verificarToken, permitir('ADMINISTRADOR'));

// Construye el filtro de fechas desde/hasta sobre una columna
function filtroFechas(query, columna) {
  const v = validador(query);
  const desde = v.fecha('desde');
  const hasta = v.fecha('hasta');
  const filtros = [];
  const binds = {};
  if (desde) { filtros.push(`${columna} >= TO_DATE(:fDesde, 'YYYY-MM-DD')`); binds.fDesde = desde; }
  if (hasta) { filtros.push(`${columna} < TO_DATE(:fHasta, 'YYYY-MM-DD') + 1`); binds.fHasta = hasta; }
  return { errores: v.errores, donde: filtros.length ? 'WHERE ' + filtros.join(' AND ') : '', binds };
}

router.get('/resumen', async (req, res) => {
  try {
    const [pacientes, dentistas, porEstado, atendidos, ingresos, tratado, pagado] = await Promise.all([
      ejecutar(`SELECT COUNT(*) AS TOTAL FROM PACIENTE`),
      ejecutar(`SELECT COUNT(*) AS TOTAL FROM DENTISTA`),
      ejecutar(`SELECT ESTADO, COUNT(*) AS TOTAL FROM CITA GROUP BY ESTADO ORDER BY ESTADO`),
      ejecutar(`SELECT COUNT(DISTINCT ID_PACIENTE) AS PACIENTES, COUNT(*) AS CITAS FROM CITA WHERE ESTADO = 'ATENDIDA'`),
      ejecutar(`SELECT NVL(SUM(CANTIDAD), 0) AS TOTAL FROM PAGO`),
      ejecutar(`SELECT NVL(SUM(CT.COSTO_APLICADO), 0) AS TOTAL
                  FROM CITA_TRATAMIENTO CT INNER JOIN CITA C ON C.ID_CITA = CT.ID_CITA
                 WHERE C.ESTADO <> 'CANCELADA'`),
      ejecutar(`SELECT NVL(SUM(P.CANTIDAD), 0) AS TOTAL
                  FROM PAGO P INNER JOIN CITA C ON C.ID_CITA = P.ID_CITA
                 WHERE C.ESTADO <> 'CANCELADA'`)
    ]);
    res.json({
      pacientes: pacientes.rows[0].TOTAL,
      dentistas: dentistas.rows[0].TOTAL,
      citasPorEstado: porEstado.rows.map(camel),
      pacientesAtendidos: atendidos.rows[0].PACIENTES,
      citasAtendidas: atendidos.rows[0].CITAS,
      ingresosTotales: dinero(ingresos.rows[0].TOTAL),
      saldoPendienteTotal: dinero(tratado.rows[0].TOTAL - pagado.rows[0].TOTAL)
    });
  } catch (err) {
    responderError(res, err, 'reporte resumen');
  }
});

router.get('/citas-por-estado', async (req, res) => {
  try {
    const f = filtroFechas(req.query, 'FECHA_CITA');
    if (f.errores.length) return res.status(400).json({ error: 'Parametros invalidos', detalles: f.errores });
    const r = await ejecutar(
      `SELECT ESTADO, COUNT(*) AS TOTAL FROM CITA ${f.donde} GROUP BY ESTADO ORDER BY ESTADO`, f.binds);
    res.json({ datos: r.rows.map(camel) });
  } catch (err) {
    responderError(res, err, 'reporte citas por estado');
  }
});

router.get('/ingresos', async (req, res) => {
  try {
    const f = filtroFechas(req.query, 'FECHA_PAGO');
    if (f.errores.length) return res.status(400).json({ error: 'Parametros invalidos', detalles: f.errores });
    const r = await ejecutar(
      `SELECT TO_CHAR(FECHA_PAGO, 'YYYY-MM') AS MES, METODO_PAGO, COUNT(*) AS NUM_PAGOS, SUM(CANTIDAD) AS TOTAL
         FROM PAGO ${f.donde}
        GROUP BY TO_CHAR(FECHA_PAGO, 'YYYY-MM'), METODO_PAGO
        ORDER BY 1, 2`, f.binds);
    const datos = r.rows.map(camel);
    res.json({ total: dinero(datos.reduce((s, d) => s + d.total, 0)), datos });
  } catch (err) {
    responderError(res, err, 'reporte de ingresos');
  }
});

router.get('/tratamientos', async (req, res) => {
  try {
    const r = await ejecutar(
      `SELECT T.ID_TRATAMIENTO, T.TIPO_TRATAMIENTO, COUNT(CT.ID_CITA) AS VECES_APLICADO,
              NVL(SUM(CT.COSTO_APLICADO), 0) AS TOTAL_FACTURADO
         FROM TRATAMIENTO T
         LEFT JOIN CITA_TRATAMIENTO CT ON CT.ID_TRATAMIENTO = T.ID_TRATAMIENTO
        GROUP BY T.ID_TRATAMIENTO, T.TIPO_TRATAMIENTO
        ORDER BY VECES_APLICADO DESC, T.TIPO_TRATAMIENTO`);
    res.json({ datos: r.rows.map(camel) });
  } catch (err) {
    responderError(res, err, 'reporte de tratamientos');
  }
});

router.get('/saldos-pendientes', async (req, res) => {
  try {
    const r = await ejecutar(
      `SELECT PA.ID_PACIENTE,
              TRIM(PA.NOMBRE || ' ' || PA.APELLIDO_P || ' ' || PA.APELLIDO_M) AS PACIENTE,
              NVL(T.TOTAL, 0) AS TOTAL_TRATAMIENTOS,
              NVL(PG.PAGADO, 0) AS TOTAL_PAGADO,
              NVL(T.TOTAL, 0) - NVL(PG.PAGADO, 0) AS SALDO_PENDIENTE
         FROM PACIENTE PA
         LEFT JOIN (SELECT C.ID_PACIENTE, SUM(CT.COSTO_APLICADO) AS TOTAL
                      FROM CITA_TRATAMIENTO CT INNER JOIN CITA C ON C.ID_CITA = CT.ID_CITA
                     WHERE C.ESTADO <> 'CANCELADA'
                     GROUP BY C.ID_PACIENTE) T ON T.ID_PACIENTE = PA.ID_PACIENTE
         LEFT JOIN (SELECT C.ID_PACIENTE, SUM(P.CANTIDAD) AS PAGADO
                      FROM PAGO P INNER JOIN CITA C ON C.ID_CITA = P.ID_CITA
                     WHERE C.ESTADO <> 'CANCELADA'
                     GROUP BY C.ID_PACIENTE) PG ON PG.ID_PACIENTE = PA.ID_PACIENTE
        WHERE NVL(T.TOTAL, 0) - NVL(PG.PAGADO, 0) > 0
        ORDER BY SALDO_PENDIENTE DESC`);
    const datos = r.rows.map(camel);
    res.json({ total: dinero(datos.reduce((s, d) => s + d.saldoPendiente, 0)), datos });
  } catch (err) {
    responderError(res, err, 'reporte de saldos pendientes');
  }
});

module.exports = router;
