// Reglas de acceso "solo lo mio" para el DENTISTA.
const { ejecutar } = require('../config/db');
const { ErrorNegocio } = require('./errores');

// Si quien consulta es DENTISTA devuelve su cedula (solo puede ver lo suyo); si no, null.
function cedulaRestringida(req) {
  if (req.usuario.rol !== 'DENTISTA') return null;
  if (!req.usuario.cedulaDentista) {
    throw new ErrorNegocio('Tu cuenta de dentista no tiene una cedula asociada', 403);
  }
  return req.usuario.cedulaDentista;
}

// Busca una cita. Si no existe -> 404. Si es DENTISTA y la cita es de otro dentista -> 403.
async function obtenerCita(req, idCita) {
  const r = await ejecutar(
    `SELECT ID_CITA, ESTADO, CEDULA_DENTISTA, ID_PACIENTE FROM CITA WHERE ID_CITA = :id`,
    { id: idCita }
  );
  const cita = r.rows[0];
  if (!cita) throw new ErrorNegocio('Cita no encontrada', 404);
  const propia = cedulaRestringida(req);
  if (propia && cita.CEDULA_DENTISTA !== propia) {
    throw new ErrorNegocio('Esta cita no corresponde a tu agenda', 403);
  }
  return cita;
}

module.exports = { cedulaRestringida, obtenerCita };
