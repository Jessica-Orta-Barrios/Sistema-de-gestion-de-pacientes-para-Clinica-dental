// Modulo de pacientes.
//   GET    /api/pacientes?buscar=&pagina=&limite=   lista con busqueda   (los 3 roles)
//   GET    /api/pacientes/:id                       un paciente          (los 3 roles)
//   GET    /api/pacientes/:id/expediente            expediente completo  (los 3 roles)
//   POST   /api/pacientes                           crear                (ADMINISTRADOR, RECEPCIONISTA)
//   PUT    /api/pacientes/:id                       modificar            (ADMINISTRADOR, RECEPCIONISTA)
//   DELETE /api/pacientes/:id                       eliminar             (ADMINISTRADOR)
const express = require('express');
const oracledb = require('oracledb');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');
const { responderError } = require('../utils/errores');
const { camel, dinero } = require('../utils/formato');
const { validarPaciente } = require('../utils/validar');

const router = express.Router();
router.use(verificarToken); // todas las rutas de este archivo exigen sesion iniciada

const LECTURA = ['ADMINISTRADOR', 'RECEPCIONISTA', 'DENTISTA'];
const ESCRITURA = ['ADMINISTRADOR', 'RECEPCIONISTA'];

// Columnas que se devuelven. La edad se calcula con la fecha de nacimiento
// (asi nunca queda desactualizada) y la fecha se envia como texto AAAA-MM-DD.
const CAMPOS = `ID_PACIENTE, NOMBRE, APELLIDO_P, APELLIDO_M,
       TRUNC(MONTHS_BETWEEN(SYSDATE, FECHA_NACIMIENTO) / 12) AS EDAD,
       TELEFONO, CORREO_ELECTRONICO,
       TO_CHAR(FECHA_NACIMIENTO, 'YYYY-MM-DD') AS FECHA_NACIMIENTO`;

// Nombres claros para el frontend (en la tabla APELLIDO_P = paterno, APELLIDO_M = materno)
function aPaciente(f) {
  return {
    id: f.ID_PACIENTE,
    nombre: f.NOMBRE,
    apellidoPaterno: f.APELLIDO_P,
    apellidoMaterno: f.APELLIDO_M,
    edad: f.EDAD,
    telefono: f.TELEFONO,
    correo: f.CORREO_ELECTRONICO,
    fechaNacimiento: f.FECHA_NACIMIENTO
  };
}

async function buscarPorId(id) {
  const r = await ejecutar(`SELECT ${CAMPOS} FROM PACIENTE WHERE ID_PACIENTE = :id`, { id });
  return r.rows[0] ? aPaciente(r.rows[0]) : null;
}

// Lee y valida el :id de la URL. Si es invalido ya responde 400 y devuelve null.
function leerId(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'id invalido' });
    return null;
  }
  return id;
}

// ---------- LISTAR / BUSCAR ----------
router.get('/', permitir(...LECTURA), async (req, res) => {
  try {
    const buscar = String(req.query.buscar || '').trim();
    const pagina = Math.max(parseInt(req.query.pagina, 10) || 1, 1);
    const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 20, 1), 100);

    let filtro = '';
    const binds = {};
    if (buscar) {
      filtro = `WHERE UPPER(NOMBRE || ' ' || APELLIDO_P || ' ' || APELLIDO_M || ' ' || TELEFONO) LIKE UPPER(:buscar)`;
      binds.buscar = `%${buscar}%`;
    }

    const conteo = await ejecutar(`SELECT COUNT(*) AS TOTAL FROM PACIENTE ${filtro}`, binds);
    const r = await ejecutar(
      `SELECT ${CAMPOS}
         FROM PACIENTE ${filtro}
        ORDER BY APELLIDO_P, APELLIDO_M, NOMBRE, ID_PACIENTE
       OFFSET :desde ROWS FETCH NEXT :limite ROWS ONLY`,
      { ...binds, desde: (pagina - 1) * limite, limite }
    );

    res.json({ total: conteo.rows[0].TOTAL, pagina, limite, datos: r.rows.map(aPaciente) });
  } catch (err) {
    responderError(res, err, 'listar pacientes');
  }
});

// ---------- EXPEDIENTE COMPLETO ----------
// (se declara antes de '/:id' para mayor claridad; las rutas no chocan)
router.get('/:id/expediente', permitir(...LECTURA), async (req, res) => {
  const id = leerId(req, res);
  if (id === null) return;
  try {
    const paciente = await buscarPorId(id);
    if (!paciente) return res.status(404).json({ error: 'Paciente no encontrado' });

    const [historial, citas, tratamientos, pagos] = await Promise.all([
      ejecutar(
        `SELECT ID_HISTORIAL, DIAGNOSTICO, ALERGIAS, ENFERMEDADES,
                TO_CHAR(FECHA_APERTURA, 'YYYY-MM-DD') AS FECHA_APERTURA
           FROM HISTORIAL_CLINICO
          WHERE ID_PACIENTE = :id
          ORDER BY ID_HISTORIAL DESC`, { id }),
      ejecutar(
        `SELECT C.ID_CITA, TO_CHAR(C.FECHA_CITA, 'YYYY-MM-DD') AS FECHA_CITA, C.HORA_CITA,
                C.ESTADO, C.MOTIVO, C.CEDULA_DENTISTA,
                TRIM(D.NOMBRE || ' ' || D.APELLIDO_PAT || ' ' || D.APELLIDO_MAT) AS DENTISTA
           FROM CITA C
          INNER JOIN DENTISTA D ON D.CEDULA_DENTISTA = C.CEDULA_DENTISTA
          WHERE C.ID_PACIENTE = :id
          ORDER BY C.FECHA_CITA DESC, C.HORA_CITA DESC`, { id }),
      ejecutar(
        `SELECT CT.ID_CITA, T.ID_TRATAMIENTO, T.TIPO_TRATAMIENTO, CT.COSTO_APLICADO
           FROM CITA_TRATAMIENTO CT
          INNER JOIN TRATAMIENTO T ON T.ID_TRATAMIENTO = CT.ID_TRATAMIENTO
          INNER JOIN CITA C ON C.ID_CITA = CT.ID_CITA
          WHERE C.ID_PACIENTE = :id
          ORDER BY CT.ID_CITA, T.ID_TRATAMIENTO`, { id }),
      ejecutar(
        `SELECT P.ID_PAGO, P.ID_CITA, P.METODO_PAGO, P.CANTIDAD, P.CONCEPTO,
                TO_CHAR(P.FECHA_PAGO, 'YYYY-MM-DD') AS FECHA_PAGO
           FROM PAGO P
          INNER JOIN CITA C ON C.ID_CITA = P.ID_CITA
          WHERE C.ID_PACIENTE = :id
          ORDER BY P.ID_PAGO`, { id })
    ]);

    // Saldo = tratamientos - pagos, sin contar las citas CANCELADA
    const canceladas = new Set(citas.rows.filter((c) => c.ESTADO === 'CANCELADA').map((c) => c.ID_CITA));
    const totalTratamientos = tratamientos.rows
      .filter((t) => !canceladas.has(t.ID_CITA))
      .reduce((suma, t) => suma + t.COSTO_APLICADO, 0);
    const totalPagado = pagos.rows
      .filter((p) => !canceladas.has(p.ID_CITA))
      .reduce((suma, p) => suma + p.CANTIDAD, 0);

    res.json({
      paciente,
      historial: historial.rows.map(camel),
      citas: citas.rows.map(camel),
      tratamientos: tratamientos.rows.map(camel),
      pagos: pagos.rows.map(camel),
      resumen: {
        totalTratamientos: dinero(totalTratamientos),
        totalPagado: dinero(totalPagado),
        saldoPendiente: dinero(totalTratamientos - totalPagado)
      }
    });
  } catch (err) {
    responderError(res, err, 'expediente del paciente');
  }
});

// ---------- UN PACIENTE ----------
router.get('/:id', permitir(...LECTURA), async (req, res) => {
  const id = leerId(req, res);
  if (id === null) return;
  try {
    const paciente = await buscarPorId(id);
    if (!paciente) return res.status(404).json({ error: 'Paciente no encontrado' });
    res.json(paciente);
  } catch (err) {
    responderError(res, err, 'obtener paciente');
  }
});

// ---------- CREAR ----------
router.post('/', permitir(...ESCRITURA), async (req, res) => {
  const { errores, datos } = validarPaciente(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });

  try {
    const r = await ejecutar(
      `INSERT INTO PACIENTE (NOMBRE, APELLIDO_P, APELLIDO_M, EDAD, TELEFONO, CORREO_ELECTRONICO, FECHA_NACIMIENTO)
       VALUES (:nombre, :apPaterno, :apMaterno, :edad, :telefono, :correo, TO_DATE(:fecha, 'YYYY-MM-DD'))
       RETURNING ID_PACIENTE INTO :id`,
      {
        nombre: datos.nombre,
        apPaterno: datos.apellidoPaterno,
        apMaterno: datos.apellidoMaterno,
        edad: datos.edad,
        telefono: datos.telefono,
        correo: datos.correo,
        fecha: datos.fechaNacimiento,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER }
      }
    );
    const nuevoId = r.outBinds.id[0];
    res.status(201).json(await buscarPorId(nuevoId));
  } catch (err) {
    responderError(res, err, 'crear paciente');
  }
});

// ---------- MODIFICAR ----------
router.put('/:id', permitir(...ESCRITURA), async (req, res) => {
  const id = leerId(req, res);
  if (id === null) return;
  const { errores, datos } = validarPaciente(req.body);
  if (errores.length) return res.status(400).json({ error: 'Datos invalidos', detalles: errores });

  try {
    const r = await ejecutar(
      `UPDATE PACIENTE
          SET NOMBRE = :nombre, APELLIDO_P = :apPaterno, APELLIDO_M = :apMaterno,
              EDAD = :edad, TELEFONO = :telefono, CORREO_ELECTRONICO = :correo,
              FECHA_NACIMIENTO = TO_DATE(:fecha, 'YYYY-MM-DD')
        WHERE ID_PACIENTE = :id`,
      {
        nombre: datos.nombre,
        apPaterno: datos.apellidoPaterno,
        apMaterno: datos.apellidoMaterno,
        edad: datos.edad,
        telefono: datos.telefono,
        correo: datos.correo,
        fecha: datos.fechaNacimiento,
        id
      }
    );
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Paciente no encontrado' });
    res.json(await buscarPorId(id));
  } catch (err) {
    responderError(res, err, 'modificar paciente');
  }
});

// ---------- ELIMINAR ----------
// Solo funciona si el paciente no tiene citas ni historial (la base lo impide con ORA-02292).
router.delete('/:id', permitir('ADMINISTRADOR'), async (req, res) => {
  const id = leerId(req, res);
  if (id === null) return;
  try {
    const r = await ejecutar(`DELETE FROM PACIENTE WHERE ID_PACIENTE = :id`, { id });
    if (r.rowsAffected === 0) return res.status(404).json({ error: 'Paciente no encontrado' });
    res.json({ mensaje: 'Paciente eliminado' });
  } catch (err) {
    responderError(res, err, 'eliminar paciente');
  }
});

module.exports = router;
