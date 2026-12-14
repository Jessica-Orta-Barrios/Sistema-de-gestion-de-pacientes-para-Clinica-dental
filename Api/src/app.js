// Punto de entrada de la API de ANTARE.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { iniciarPool, ejecutar, cerrarPool } = require('./config/db');

// Revisa que el .env este completo antes de arrancar
const requeridas = ['DB_USER', 'DB_PASSWORD', 'DB_CONNECT', 'DB_SCHEMA', 'JWT_SECRET'];
const faltan = requeridas.filter((v) => !process.env[v]);
if (faltan.length) {
  console.error('Faltan variables en el .env:', faltan.join(', '));
  process.exit(1);
}
if (process.env.JWT_SECRET.length < 32) {
  console.error('JWT_SECRET debe tener al menos 32 caracteres');
  process.exit(1);
}

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : false }));
app.use(express.json());

// Comprueba que la API y Oracle responden
app.get('/api/salud', async (req, res) => {
  try {
    const r = await ejecutar(`SELECT 'OK' AS ESTADO FROM DUAL`);
    res.json({ api: 'OK', oracle: r.rows[0].ESTADO });
  } catch (err) {
    console.error('Error de conexion a Oracle:', err.message);
    res.status(500).json({ api: 'OK', oracle: 'ERROR' });
  }
});

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/pacientes', require('./routes/pacientes.routes'));
app.use('/api/citas', require('./routes/citas.routes'));
app.use('/api/tratamientos', require('./routes/tratamientos.routes'));
app.use('/api/pagos', require('./routes/pagos.routes'));
app.use('/api/historial', require('./routes/historial.routes'));
app.use('/api/dentistas', require('./routes/dentistas.routes'));
app.use('/api/recepcionistas', require('./routes/recepcionistas.routes'));
app.use('/api/usuarios', require('./routes/usuarios.routes'));
app.use('/api/reportes', require('./routes/reportes.routes'));

// Ruta no encontrada
app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Errores no controlados (por ejemplo, JSON mal formado)
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalido' });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const PUERTO = process.env.PORT || 3000;
iniciarPool()
  .then(() => app.listen(PUERTO, () => console.log(`API ANTARE en http://localhost:${PUERTO}`)))
  .catch((err) => {
    console.error('No se pudo conectar a Oracle:', err.message);
    process.exit(1);
  });

process.on('SIGINT', async () => {
  try { await cerrarPool(); } catch (e) { /* ignorar */ }
  process.exit(0);
});
