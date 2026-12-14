// Middlewares de seguridad: verificar el token y restringir por rol.
const jwt = require('jsonwebtoken');

// 1) Revisa que la peticion traiga "Authorization: Bearer <token>" valido.
//    Si es valido, deja los datos del usuario en req.usuario.
function verificarToken(req, res, next) {
  const cabecera = req.headers.authorization || '';
  const [tipo, token] = cabecera.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Token requerido' });
  }
  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token invalido o expirado' });
  }
}

// 2) Permite el paso solo a los roles indicados. Se usa DESPUES de verificarToken.
//    Ejemplo: router.get('/', verificarToken, permitir('ADMINISTRADOR', 'RECEPCIONISTA'), ...)
function permitir(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta accion' });
    }
    next();
  };
}

module.exports = { verificarToken, permitir };
