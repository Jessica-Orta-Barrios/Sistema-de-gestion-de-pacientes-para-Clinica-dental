// Manejo de errores: traduce los errores de Oracle (ORA-xxxxx) a respuestas HTTP entendibles.
//   400 = el dato enviado no es valido    404 = no existe
//   403 = sin permiso sobre ese registro  409 = choca con otro registro (duplicado, en uso)

// Error "de negocio": una regla que la API detecta (no es un error de Oracle).
//   throw new ErrorNegocio('Cita no encontrada', 404);
class ErrorNegocio extends Error {
  constructor(mensaje, http = 400) {
    super(mensaje);
    this.http = http;
  }
}

// Mensajes segun el nombre de la restriccion que Oracle menciona en el error.
const DUPLICADO = { // ORA-00001
  UQ_PACIENTE_CORREO: 'Ya existe un paciente con ese correo',
  UQ_DENTISTA_CORREO: 'Ya existe un dentista con ese correo',
  PK_DENTISTA: 'Ya existe un dentista con esa cedula',
  UQ_RECEPCIONISTA_CORREO: 'Ya existe una recepcionista con ese correo',
  UQ_USUARIO_CORREO: 'Ya existe un usuario con ese correo',
  UQ_USUARIO_DENTISTA: 'Ese dentista ya tiene una cuenta de usuario',
  UQ_USUARIO_RECEPCIONISTA: 'Esa recepcionista ya tiene una cuenta de usuario',
  UQ_CITA_DENTISTA_HORARIO: 'El dentista ya tiene una cita a esa fecha y hora',
  PK_CITA_TRATAMIENTO: 'Ese tratamiento ya esta asignado a la cita'
};
const NO_EXISTE = { // ORA-02291 (la llave foranea apunta a algo que no existe)
  FK_CITA_PACIENTE: 'El paciente no existe',
  FK_CITA_DENTISTA: 'El dentista no existe',
  FK_CITA_RECEPCIONISTA: 'La recepcionista no existe',
  FK_CT_CITA: 'La cita no existe',
  FK_CT_TRATAMIENTO: 'El tratamiento no existe',
  FK_HISTORIAL_PACIENTE: 'El paciente no existe',
  FK_PAGO_CITA: 'La cita no existe',
  FK_USUARIO_DENTISTA: 'El dentista no existe',
  FK_USUARIO_RECEPCIONISTA: 'La recepcionista no existe'
};
const EN_USO = { // ORA-02292 (se intento borrar algo que otras tablas usan)
  FK_CITA_PACIENTE: 'el paciente tiene citas registradas',
  FK_HISTORIAL_PACIENTE: 'el paciente tiene historial clinico',
  FK_CITA_DENTISTA: 'el dentista tiene citas registradas',
  FK_USUARIO_DENTISTA: 'el dentista tiene una cuenta de usuario (eliminala primero)',
  FK_CITA_RECEPCIONISTA: 'la recepcionista tiene citas registradas',
  FK_USUARIO_RECEPCIONISTA: 'la recepcionista tiene una cuenta de usuario (eliminala primero)',
  FK_CT_TRATAMIENTO: 'el tratamiento esta asignado a citas',
  FK_CT_CITA: 'la cita tiene tratamientos asignados',
  FK_PAGO_CITA: 'la cita tiene pagos registrados'
};
const REGLA = { // ORA-02290 (no cumple un CHECK)
  CK_PACIENTE_EDAD: 'La edad debe estar entre 1 y 120 anos',
  CK_TRATAMIENTO_COSTO: 'El costo no puede ser negativo',
  CK_CT_COSTO: 'El costo aplicado no puede ser negativo',
  CK_PAGO_CANTIDAD: 'La cantidad debe ser mayor a cero',
  CK_PAGO_METODO: 'Metodo de pago invalido (Efectivo, Tarjeta o Transferencia)',
  CK_CITA_ESTADO: 'Estado de cita invalido',
  CK_USUARIO_ROL: 'Rol invalido',
  CK_USUARIO_ROL_PERSONA: 'El rol no coincide con la persona asociada (dentista o recepcionista)'
};

// Saca "UQ_PACIENTE_CORREO" de "...(ANTARE_OWNER.UQ_PACIENTE_CORREO) violated"
function nombreRestriccion(msg) {
  const m = /\(\w+\.(\w+)\)/.exec(msg || '');
  return m ? m[1] : '';
}

function responderError(res, err, contexto = '') {
  if (err instanceof ErrorNegocio) {
    return res.status(err.http).json({ error: err.message });
  }

  const num = err.errorNum;        // numero del error ORA, ej. 1 para ORA-00001
  const msg = err.message || '';
  const nombre = nombreRestriccion(msg);

  if (num === 1) {
    return res.status(409).json({ error: DUPLICADO[nombre] || 'El registro ya existe' });
  }
  if (num === 2292) {
    const motivo = EN_USO[nombre] || 'tiene registros relacionados';
    return res.status(409).json({ error: `No se puede eliminar: ${motivo}` });
  }
  if (num === 2291) {
    return res.status(400).json({ error: NO_EXISTE[nombre] || 'Uno de los registros relacionados no existe' });
  }
  if (num === 2290) {
    return res.status(400).json({ error: REGLA[nombre] || 'Un dato no cumple las reglas de la base de datos' });
  }
  if (num === 1400) {
    return res.status(400).json({ error: 'Falta un dato obligatorio' });
  }
  if (num === 12899) {
    return res.status(400).json({ error: 'Un dato excede la longitud permitida' });
  }
  if (num >= 20000 && num <= 20999) { // RAISE_APPLICATION_ERROR de tus triggers/procedimientos
    const mensaje = msg.replace(/^ORA-\d+:\s*/, '').split('\n')[0];
    return res.status(400).json({ error: mensaje });
  }

  console.error(`Error en ${contexto}:`, err);
  return res.status(500).json({ error: 'Error interno del servidor' });
}

module.exports = { responderError, ErrorNegocio };
