// Inicio de sesion del personal (ADMINISTRADOR, DENTISTA, RECEPCIONISTA).
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { ejecutar } = require('../config/db');
const { verificarToken, permitir } = require('../middleware/auth');

const router = express.Router();
const MAX_INTENTOS = 5;

// POST /api/auth/login   body: { "correo": "...", "password": "..." }
router.post('/login', async (req, res) => {
  const { correo, password } = req.body || {};
  if (typeof correo !== 'string' || typeof password !== 'string' || !correo || !password) {
    return res.status(400).json({ error: 'Correo y contrasena son obligatorios' });
  }

  try {
    // 1. Buscar al usuario por correo
    const r = await ejecutar(
      `SELECT ID_USUARIO, PASSWORD_HASH, ROL, ACTIVO, CEDULA_DENTISTA, ID_RECEPCIONISTA
         FROM USUARIO
        WHERE LOWER(CORREO_ELECTRONICO) = :correo`,
      { correo: correo.trim().toLowerCase() }
    );
    const usuario = r.rows[0];

    // Mismo mensaje si el correo no existe o la clave es incorrecta (no da pistas)
    if (!usuario) {
      return res.status(401).json({ error: 'Correo o contrasena incorrectos' });
    }

    // 2. Cuenta bloqueada
    if (usuario.ACTIVO !== 1) {
      return res.status(403).json({ error: 'Cuenta bloqueada. Contacta al administrador' });
    }

    // 3. Comparar la contrasena con el hash guardado
    const coincide = await bcrypt.compare(password, usuario.PASSWORD_HASH);

    if (!coincide) {
      // Suma 1 intento y bloquea la cuenta (ACTIVO = 0) al llegar a MAX_INTENTOS
      await ejecutar(
        `UPDATE USUARIO
            SET INTENTOS_FALLIDOS = INTENTOS_FALLIDOS + 1,
                ACTIVO = CASE WHEN INTENTOS_FALLIDOS + 1 >= :max THEN 0 ELSE ACTIVO END
          WHERE ID_USUARIO = :id`,
        { max: MAX_INTENTOS, id: usuario.ID_USUARIO }
      );
      return res.status(401).json({ error: 'Correo o contrasena incorrectos' });
    }

    // 4. Acceso correcto: reiniciar intentos y guardar el ultimo acceso
    await ejecutar(
      `UPDATE USUARIO
          SET INTENTOS_FALLIDOS = 0, ULTIMO_ACCESO = SYSDATE
        WHERE ID_USUARIO = :id`,
      { id: usuario.ID_USUARIO }
    );

    // 5. Crear el token con lo que necesitaran los demas endpoints
    const token = jwt.sign(
      {
        id: usuario.ID_USUARIO,
        rol: usuario.ROL,
        cedulaDentista: usuario.CEDULA_DENTISTA,      // solo si es DENTISTA
        idRecepcionista: usuario.ID_RECEPCIONISTA     // solo si es RECEPCIONISTA
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRA || '8h' }
    );

    return res.json({ token, usuario: { correo: correo.trim().toLowerCase(), rol: usuario.ROL } });
  } catch (err) {
    console.error('Error en login:', err);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// GET /api/auth/me  -> devuelve los datos del token (sirve para probar la sesion)
router.get('/me', verificarToken, (req, res) => {
  res.json({ usuario: req.usuario });
});

// GET /api/auth/solo-admin -> ruta de PRUEBA para comprobar el error 403. Borrala despues.
router.get('/solo-admin', verificarToken, permitir('ADMINISTRADOR'), (req, res) => {
  res.json({ mensaje: 'Hola administrador' });
});

module.exports = router;
