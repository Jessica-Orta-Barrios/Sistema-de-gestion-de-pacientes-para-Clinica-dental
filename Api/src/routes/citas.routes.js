// Modulo de citas (incluye los tratamientos asignados a cada cita).
//   GET    /api/citas                              lista con filtros         (los 3 roles; el DENTISTA solo ve las suyas)
//   GET    /api/citas/:id                          detalle + tratamientos + pagos
//   POST   /api/citas                              agendar                   (ADMINISTRADOR, RECEPCIONISTA)
//   PUT    /api/citas/:id                          reprogramar / editar      (ADMINISTRADOR, RECEPCIONISTA)
//   PATCH  /api/citas/:id/estado                   cambiar estado            (los 3 roles; el DENTISTA solo las suyas)
//   DELETE /api/citas/:id                          eliminar                  (ADMINISTRADOR)
//   GET    /api/citas/:id/tratamientos             tratamientos de la cita   (los 3 roles)
//   POST   /api/citas/:id/tratamientos             asignar tratamiento       (ADMINISTRADOR, DENTISTA)
//   PUT    /api/citas/:id/tratamientos/:idTratamiento   cambiar costo aplicado (ADMINISTRADOR)
//   DELETE /api/citas/:id/tratamientos/:idTratamiento   quitar tratamiento     (ADMINISTRADOR, DENTISTA)
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar, transaccion } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError, ErrorNegocio } = require('../utils/errores');
const { camel, dinero, paginacion, paramEntero } = require('../utils/formato');
const { validador, hoyISO } = require('../utils/campos');
const { cedulaRestringida, obtenerCita } = require('../utils/acceso');

const router = express.Router();
router.use(verificarToken);
router.param('id', paramEntero);
router.param('idTratamiento', paramEntero);

const TODOS = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];
const AGENDA = ['ADMINISTRADOR', 'RECEPCIONISTA'];
const ESTADOS = ['PENDIENTE', 'CONFIRMADA', 'ATENDIDA', 'CANCELADA'];

// Cambios de estado permitidos
const TRANSICIONES = {
  PENDIENTE: ['CONFIRMADA', 'ATENDIDA', 'CANCELADA'],
  CONFIRMADA: ['ATENDIDA', 'CANCELADA'],
  ATENDIDA: [],
  CANCELADA: []
};

const SELECT_CITA = `
  SELECT C.ID_CITA, TO_CHAR(C.FECHA_CITA, 'YYYY-MM-DD') AS FECHA_CITA, C.HORA_CITA, C.ESTADO, C.MOTIVO,
         C.ID_PACIENTE, TRIM(PA.NOMBRE || ' ' || PA.APELLIDO_P || ' ' || PA.APELLIDO_M) AS PACIENTE,
         C.CEDULA_DENTISTA, TRIM(D.NOMBRE || ' ' || D.APELLIDO_PAT || ' ' || D.APELLIDO_MAT) AS DENTISTA,
         C.ID_RECEPCIONISTA, TRIM(R.NOMBRE || ' ' || R.APELLIDO_PATERNO) AS RECEPCIONISTA
    FROM CITA C
   INNER JOIN PACIENTE PA ON PA.ID_PACIENTE = C.ID_PACIENTE
   INNER JOIN DENTISTA D ON D.CEDULA_DENTISTA = C.CEDULA_DENTISTA
   INNER JOIN RECEPCIONISTA R ON R.ID_RECEPCIONISTA = C.ID_RECEPCIONISTA`;

async function citaDetallada(id) {
  const r = await ejecutar(`${SELECT_CITA} WHERE C.ID_CITA = :id`, { id });
  return r.rows[0] ? camel(r.rows[0]) : null;
}

async function tratamientosDeCita(idCita) {
  const r = await ejecutar(
    `SELECT CT.ID_TRATAMIENTO, T.TIPO_TRATAMIENTO, T.DESCRIPCION, CT.COSTO_APLICADO
       FROM CITA_TRATAMIENTO CT
      INNER JOIN TRATAMIENTO T ON T.ID_TRATAMIENTO = CT.ID_TRATAMIENTO
      WHERE CT.ID_CITA = :id
      ORDER BY CT.ID_TRATAMIENTO`, { id: idCita });
  return r.rows.map(camel);
}

// Lee y valida el cuerpo de POST y PUT
function leerCita(req, esAlta) {
  const v = validador(req.body);
  const datos = {
    fechaCita: v.fecha('fechaCita', { obligatorio: true }),
    horaCita: v.hora('horaCita', { obligatorio: true }),
    motivo: v.texto('motivo', { max: 150 }),
    idPaciente: v.entero('idPaciente', { obligatorio: true }),
    cedulaDentista: v.texto('cedulaDentista', { obligatorio: true, max: 18 })
  };
  if (datos.fechaCita && datos.fechaCita < hoyISO()) {
    v.errores.push('fechaCita no puede ser una fecha pasada');
  }
  if (esAlta) {
    datos.estado = v.opcion('estado', ['PENDIENTE', 'CONFIRMADA']) || 'PENDIENTE';
    if (req.usuario.rol === 'ADMINISTRADOR') {
      // el administrador no es recepcionista: debe indicar quien agenda
      datos.idRecepcionista = v.entero('idRecepcionista', { obligatorio: true });
    } else {
      datos.idRecepcionista = req.usuario.idRecepcionista;
      if (!datos.idRecepcionista) v.errores.push('tu cuenta no tiene una recepcionista asociada');
    }
  }
  return { errores: v.errores, datos };
}

// ---------- LISTAR ----------
router.get('/', permitir(...TODOS), async (req, res) => {
  try {
    const v = validador(req.query);
    const fecha = v.fecha('fecha');
    const fDesde = v.fecha('desde');
    const fHasta = v.fecha('hasta');
    const estado = v.opcion('estado', ESTADOS);
    const idPaciente = v.entero('idPaciente');
    let cedula = v.texto('cedulaDentista', { max: 18 });
    if (v.errores.length) return res.status(400).json({ error: 'Parametros invalidos', detalles: v.errores });

    const propia = cedulaRestringida(req);
    if (propia) cedula = propia; // el dentista solo ve su agenda

    const filtros = [];
    const binds = {};
    if (fecha) { filtros.push(`TRUNC(C.FECHA_CITA) = TO_DATE(:fecha, 'YYYY-MM-DD')`); binds.fecha = fecha; }
    if (fDesde) { filtros.push(`C.FECHA_CITA >= TO_DATE(:fDesde, 'YYYY-MM-DD')`); binds.fDesde = fDesde; }
    if (fHasta) { filtros.push(`C.FECHA_CITA < TO_DATE(:fHasta, 'YYYY-MM-DD') + 1`); binds.fHasta = fHasta; }
    if (estado) { filtros.push(`C.ESTADO = :estado`); binds.estado = estado; }
    if (idPaciente) { filtros.push(`C.ID_PACIENTE = :idPaciente`); binds.idPaciente = idPaciente; }
    if (cedula) { filtros.push(`C.CEDULA_DENTISTA = :cedula`); binds.cedula = cedula; }
    const donde = filtros.length ? 'WHERE ' + filtros.join(' AND ') : '';

    const { pagina, limite, salto } = paginacion(req.query);
    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM CITA C ${donde}`, binds);
    const r = await ejecutar(
      `${SELECT_CITA} ${donde}
        ORDER BY C.FECHA_CITA, C.HORA_CITA, C.ID_CITA
       OFFSET :salto ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, salto, limite }
    );
    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(camel) });
  } catch (err) {
    responderError(res, err, 'listar citas');
  }
});

// ---------- DETALLE ----------
router.get('/:id', permitir(...TODOS), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await obtenerCita(req, id); // 404 si no existe, 403 si es de otro dentista
    const cita = await citaDetallada(id);
    const tratamientos = await tratamientosDeCita(id);
    const pagos = await ejecutar(
      `SELECT ID_PAGO, METODO_PAGO, CANTIDAD, CONCEPTO, TO_CHAR(FECHA_PAGO, 'YYYY-MM-DD') AS FECHA_PAGO
         FROM PAGO WHERE ID_CITA = :id ORDER BY ID_PAGO`, { id });

    const total = tratamientos.reduce((s, t) => s + t.costoAplicado, 0);
    const pagado = pagos.rows.reduce((s, p) => s + p.CANTIDAD, 0);
    res.json({
      ...cita,
      tratamientos,
      pagos: pagos.rows.map(camel),
      resumen: { totalTratamientos: dinero(total), totalPagado: dinero(pagado), saldoPendiente: dinero(total - pagado) }
    });
  } catch (err) {
    responderError(res, err, 'detalle de cita');
  }
});

// ---------- AGENDAR ----------
router.post('/', permitir(...AGENDA), async (req, res) => {
  const { errores, datos } = leerCita(req, true);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const r = await ejecutar(
      `INSERT INTO CITA (FECHA_CITA, HORA_CITA, ESTADO, MOTIVO, ID_PACIENTE, CEDULA_DENTISTA, ID_RECEPCIONISTA)
       VALUES (TO_DATE(:fecha, 'YYYY-MM-DD'), :hora, :estado, :motivo, :idPaciente, :cedula, :idRecep)
       RETURNING ID_CITA INTO :id`,
      {
        fecha: datos.fechaCita, hora: datos.horaCita, estado: datos.estado, motivo: datos.motivo,
        idPaciente: datos.idPaciente, cedula: datos.cedulaDentista, idRecep: datos.idRecepcionista,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
      }
    );
    res.status(201).json(await citaDetallada(r.outBinds.id[0]));
  } catch (err) {
    responderError(res, err, 'agendar cita'); // aqui llegan: horario ocupado (409), fecha pasada (400), paciente/dentista inexistente (400)
  }
});

// ---------- EDITAR / REPROGRAMAR ----------
router.put('/:id', permitir(...AGENDA), async (req, res) => {
  const id = Number(req.params.id);
  const { errores, datos } = leerCita(req, false);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });
  try {
    const actual = await obtenerCita(req, id);
    if (!['PENDIENTE', 'CONFIRMADA'].includes(actual.ESTADO)) {
      throw new ErrorNegocio(`No se puede modificar una cita ${actual.ESTADO}`, 409);
    }
    await ejecutar(
      `UPDATE CITA
          SET FECHA_CITA = TO_DATE(:fecha, 'YYYY-MM-DD'), HORA_CITA = :hora, MOTIVO = :motivo,
              ID_PACIENTE = :idPaciente, CEDULA_DENTISTA = :cedula
        WHERE ID_CITA = :id`,
      {
        fecha: datos.fechaCita, hora: datos.horaCita, motivo: datos.motivo,
        idPaciente: datos.idPaciente, cedula: datos.cedulaDentista, id
      }
    );
    res.json(await citaDetallada(id));
  } catch (err) {
    responderError(res, err, 'modificar cita');
  }
});

// ---------- CAMBIAR ESTADO ----------
router.patch('/:id/estado', permitir(...TODOS), async (req, res) => {
  const id = Number(req.params.id);
  const v = validador(req.body);
  const nuevo = v.opcion('estado', ESTADOS, { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const actual = await obtenerCita(req, id);
    if (!TRANSICIONES[actual.ESTADO].includes(nuevo)) {
      const permitidos = TRANSICIONES[actual.ESTADO].join(', ') || 'ninguno';
      throw new ErrorNegocio(`Una cita ${actual.ESTADO} no puede pasar a ${nuevo} (permitidos: ${permitidos})`, 409);
    }
    // "AND ESTADO = :anterior" evita pisar un cambio hecho por otra persona al mismo tiempo
    const r = await ejecutar(
      `UPDATE CITA SET ESTADO = :nuevo WHERE ID_CITA = :id AND ESTADO = :anterior`,
      { nuevo, id, anterior: actual.ESTADO }
    );
    if (r.rowsAffected === 0) throw new ErrorNegocio('La cita cambio de estado; consultala de nuevo', 409);
    res.json(await citaDetallada(id));
  } catch (err) {
    responderError(res, err, 'cambiar estado de cita');
  }
});

// ---------- ELIMINAR ----------
// Lo normal es CANCELAR; eliminar solo funciona si la cita no tiene tratamientos ni pagos.
router.delete('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  try {
    const r = await ejecutar(`DELETE FROM CITA WHERE ID_CITA = :id`, { id: Number(req.params.id) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Cita no encontrada' });
    res.json({ mensaje: 'Cita eliminada' });
  } catch (err) {
    responderError(res, err, 'eliminar cita');
  }
});

// ================= TRATAMIENTOS DE LA CITA =================

router.get('/:id/tratamientos', permitir(...TODOS), async (req, res) => {
  try {
    const id = Number(req.params.id);
    await obtenerCita(req, id);
    const tratamientos = await tratamientosDeCita(id);
    const total = dinero(tratamientos.reduce((s, t) => s + t.costoAplicado, 0));
    res.json({ tratamientos, total });
  } catch (err) {
    responderError(res, err, 'tratamientos de la cita');
  }
});

// body: { "idTratamiento": 1, "costoAplicado": 450 }   (costoAplicado es opcional: si falta, se usa el del catalogo)
router.post('/:id/tratamientos', permitir('ADMINISTRADOR', 'DENTISTA'), async (req, res) => {
  const id = Number(req.params.id);
  const v = validador(req.body);
  const idTratamiento = v.entero('idTratamiento', { obligatorio: true });
  const costo = v.numero('costoAplicado');
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const cita = await obtenerCita(req, id);
    if (cita.ESTADO === 'CANCELADA') {
      throw new ErrorNegocio('No se pueden asignar tratamientos a una cita cancelada', 409);
    }
    // INSERT ... SELECT: si el tratamiento no existe en el catalogo no inserta nada
    const r = costo === null
      ? await ejecutar(
          `INSERT INTO CITA_TRATAMIENTO (ID_CITA, ID_TRATAMIENTO, COSTO_APLICADO)
           SELECT :idCita, ID_TRATAMIENTO, COSTO FROM TRATAMIENTO WHERE ID_TRATAMIENTO = :idTrat`,
          { idCita: id, idTrat: idTratamiento })
      : await ejecutar(
          `INSERT INTO CITA_TRATAMIENTO (ID_CITA, ID_TRATAMIENTO, COSTO_APLICADO)
           SELECT :idCita, ID_TRATAMIENTO, :costo FROM TRATAMIENTO WHERE ID_TRATAMIENTO = :idTrat`,
          { idCita: id, idTrat: idTratamiento, costo });
    if (r.rowsAffected === 0) throw new ErrorNegocio('El tratamiento no existe', 404);

    const tratamientos = await tratamientosDeCita(id);
    res.status(201).json({ tratamientos, total: dinero(tratamientos.reduce((s, t) => s + t.costoAplicado, 0)) });
  } catch (err) {
    responderError(res, err, 'asignar tratamiento');
  }
});

// body: { "costoAplicado": 400 }
router.put('/:id/tratamientos/:idTratamiento', permitir('ADMINISTRADOR'), async (req, res) => {
  const v = validador(req.body);
  const costo = v.numero('costoAplicado', { obligatorio: true });
  if (v.errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: v.errores });
  try {
    const r = await ejecutar(
      `UPDATE CITA_TRATAMIENTO SET COSTO_APLICADO = :costo WHERE ID_CITA = :idCita AND ID_TRATAMIENTO = :idTrat`,
      { costo, idCita: Number(req.params.id), idTrat: Number(req.params.idTratamiento) });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Esa cita no tiene ese tratamiento' });
    const tratamientos = await tratamientosDeCita(Number(req.params.id));
    res.json({ tratamientos, total: dinero(tratamientos.reduce((s, t) => s + t.costoAplicado, 0)) });
  } catch (err) {
    responderError(res, err, 'modificar costo del tratamiento');
  }
});

router.delete('/:id/tratamientos/:idTratamiento', permitir('ADMINISTRADOR', 'DENTISTA'), async (req, res) => {
  const idCita = Number(req.params.id);
  const idTrat = Number(req.params.idTratamiento);
  try {
    await obtenerCita(req, idCita);
    await transaccion(async (conn) => {
      // Bloquea la cita para que nadie registre un pago mientras se hacen las cuentas
      await conn.execute(`SELECT ID_CITA FROM CITA WHERE ID_CITA = :id FOR UPDATE`, { id: idCita });

      const t = await conn.execute(
        `SELECT COSTO_APLICADO FROM CITA_TRATAMIENTO WHERE ID_CITA = :idCita AND ID_TRATAMIENTO = :idTrat`,
        { idCita, idTrat });
      if (!t.rows.length) throw new ErrorNegocio('Esa cita no tiene ese tratamiento', 404);

      const suma = await conn.execute(
        `SELECT NVL(SUM(COSTO_APLICADO), 0) AS TOTAL FROM CITA_TRATAMIENTO WHERE ID_CITA = :id`, { id: idCita });
      const pag = await conn.execute(
        `SELECT NVL(SUM(CANTIDAD), 0) AS PAGADO FROM PAGO WHERE ID_CITA = :id`, { id: idCita });

      const totalNuevo = dinero(suma.rows[0].TOTAL - t.rows[0].COSTO_APLICADO);
      if (pag.rows[0].PAGADO > totalNuevo) {
        throw new ErrorNegocio('No se puede quitar: los pagos registrados superarian el nuevo total de la cita', 409);
      }
      await conn.execute(
        `DELETE FROM CITA_TRATAMIENTO WHERE ID_CITA = :idCita AND ID_TRATAMIENTO = :idTrat`, { idCita, idTrat });
    });
    res.json({ mensaje: 'Tratamiento quitado de la cita' });
  } catch (err) {
    responderError(res, err, 'quitar tratamiento');
  }
});

module.exports = router;
