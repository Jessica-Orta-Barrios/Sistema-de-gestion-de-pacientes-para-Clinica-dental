// ============================================================================
// Cliente minimo para consumir la API de ANTARE desde HTML + JavaScript
// (sin librerias). Copialo a tu proyecto y cargalo antes de tus scripts:
//     <script src="api-cliente.js"></script>
// Lee docs/API.md para ver todas las rutas disponibles.
// ============================================================================

// 1) Direccion de la API. Si corre en otra computadora usa su IP:
//    const API_URL = 'http://192.168.1.50:3000/api';
const API_URL = 'http://localhost:3000/api';
const PAGINA_LOGIN = 'login.html'; // a donde mandar al usuario cuando su sesion vence

// Error que lanza api() cuando el servidor responde con un fallo
class ErrorApi extends Error {
  constructor(mensaje, estado, detalles) {
    super(mensaje);
    this.estado = estado;           // 400, 403, 409, ... (0 = no hubo conexion)
    this.detalles = detalles || []; // lista de campos invalidos (en errores 400)
  }
}

// 2) Sesion: el token se guarda solo mientras la pestana este abierta
const Sesion = {
  guardar(token, usuario) {
    sessionStorage.setItem('token', token);
    sessionStorage.setItem('usuario', JSON.stringify(usuario));
  },
  token() { return sessionStorage.getItem('token'); },
  usuario() {
    const u = sessionStorage.getItem('usuario');
    return u ? JSON.parse(u) : null; // { correo, rol }
  },
  cerrar() { sessionStorage.clear(); }
};

// Para mostrar u ocultar menus segun el rol:  if (tieneRol('ADMINISTRADOR')) { ... }
function tieneRol(...roles) {
  const u = Sesion.usuario();
  return !!u && roles.includes(u.rol);
}

// 3) Funcion unica para hablar con la API.
//    api('GET', '/pacientes?buscar=ana')
//    api('POST', '/pacientes', { nombre: 'Ana', ... })
async function api(metodo, ruta, cuerpo) {
  const opciones = { method: metodo, headers: {} };
  if (Sesion.token()) opciones.headers['Authorization'] = 'Bearer ' + Sesion.token();
  if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(cuerpo);
  }

  let respuesta;
  try {
    respuesta = await fetch(API_URL + ruta, opciones);
  } catch (e) {
    throw new ErrorApi('No se pudo conectar con el servidor', 0);
  }

  let datos = null;
  try { datos = await respuesta.json(); } catch (e) { /* respuesta sin cuerpo */ }

  // Sesion vencida o token invalido: volver al login (el 401 del propio login es otra cosa)
  if (respuesta.status === 401 && ruta !== '/auth/login') {
    Sesion.cerrar();
    window.location.href = PAGINA_LOGIN;
  }
  if (!respuesta.ok) {
    throw new ErrorApi((datos && datos.error) || 'Error inesperado', respuesta.status, datos && datos.detalles);
  }
  return datos;
}

// 4) Inicio y cierre de sesion
async function iniciarSesion(correo, password) {
  const r = await api('POST', '/auth/login', { correo, password });
  Sesion.guardar(r.token, r.usuario);
  return r.usuario; // { correo, rol }
}
function cerrarSesion() {
  Sesion.cerrar();
  window.location.href = PAGINA_LOGIN;
}

// ============================ EJEMPLOS DE USO ===============================
// Login:
//   try { const u = await iniciarSesion(correo, password); window.location.href = 'inicio.html'; }
//   catch (e) { alert(e.message); }          // e.estado = 401 o 403 (cuenta bloqueada)
//
// Listar con busqueda:
//   const r = await api('GET', '/pacientes?buscar=' + encodeURIComponent(texto));
//   r.datos.forEach(p => console.log(p.nombre, p.apellidoPaterno));
//
// Crear y mostrar errores de validacion:
//   try { await api('POST', '/pacientes', formulario); }
//   catch (e) { alert(e.message + '\n' + e.detalles.join('\n')); }
//
// Agendar, cambiar estado, registrar pago:
//   await api('POST',  '/citas', { fechaCita: '2027-01-15', horaCita: '09:00', idPaciente: 4, cedulaDentista: 'CED001' });
//   await api('PATCH', '/citas/8/estado', { estado: 'CONFIRMADA' });
//   await api('POST',  '/pagos', { idCita: 8, metodoPago: 'Efectivo', cantidad: 200 });
// ============================================================================
