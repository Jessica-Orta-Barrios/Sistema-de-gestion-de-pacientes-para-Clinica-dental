/* ===== ANTARE � L�gica del login =====
   Usa api-cliente.js (API del equipo): POST /api/auth/login { correo, password }
   La API responde { token, usuario: { correo, rol } } y la sesi�n se guarda en sessionStorage.
   El selector de rol de la pantalla es una comodidad: la API es quien decide el rol real,
   as� que aqu� solo comprobamos que coincida con el elegido.                              */

// Panel al que se enviar� a cada rol tras entrar (los crearemos despu�s)
const PANEL_POR_ROL = {
  ADMINISTRADOR: "panel-admin.html",
  DENTISTA:      "panel-dentista.html",
  RECEPCIONISTA: "panel-recepcionista.html",
};
const REDIRIGIR = true; // cambiar a true cuando existan los paneles

const $ = (id) => document.getElementById(id);
const form = $("formLogin"), correo = $("correo"), pass = $("password"), aviso = $("aviso"), btn = $("btnEntrar");

/* ---------- Validaci�n de campos ---------- */
const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function marcar(input, errorEl, mensaje) {
  errorEl.textContent = mensaje;
  input.closest(".campo").classList.toggle("invalido", Boolean(mensaje));
  return !mensaje;
}

function validarCampos() {
  const okCorreo = marcar(correo, $("errCorreo"),
    !correo.value.trim() ? "Escribe tu correo electr�nico."
    : !REGEX_CORREO.test(correo.value.trim()) ? "El formato del correo no es v�lido." : "");
  const okPass = marcar(pass, $("errPass"), !pass.value ? "Escribe tu contrase�a." : "");
  return okCorreo && okPass;
}

/* ---------- Mensajes ---------- */
function mostrarAviso(texto, ok = false) {
  aviso.textContent = texto; aviso.hidden = false; aviso.classList.toggle("ok", ok);
}

function mensajeDeError(e) {
  if (e.estado === 0)   return "No se pudo conectar con el servidor. Verifica que la API est� encendida.";
  if (e.estado === 401) return "Correo o contrase�a incorrectos.";
  if (e.estado === 403) return "Tu cuenta est� bloqueada o desactivada. Contacta al administrador.";
  if (e.estado === 400) return "Revisa los datos ingresados.";
  return e.message || "Ocurri� un error inesperado.";
}

/* ---------- Eventos ---------- */
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  aviso.hidden = true;
  if (!validarCampos()) return;

  const rolElegido = form.elements["rol"].value;
  btn.disabled = true; btn.textContent = "Verificando�";

  try {
    const usuario = await iniciarSesion(correo.value.trim(), pass.value); // { correo, rol }

    if (usuario.rol !== rolElegido) {          // el perfil elegido no es el de la cuenta
      Sesion.cerrar();
      mostrarAviso("Tu cuenta no tiene el perfil seleccionado. Elige el rol correcto.");
      pass.value = "";
      btn.disabled = false; btn.textContent = "Iniciar sesi�n";
      return;
    }

    mostrarAviso(`Bienvenido. Entrando como ${usuario.rol.toLowerCase()}�`, true);
    if (REDIRIGIR && ["ADMINISTRADOR", "DENTISTA", "RECEPCIONISTA"].includes(usuario.rol)) setTimeout(() => (window.location.href = PANEL_POR_ROL[usuario.rol]), 900);
    else btn.textContent = "Sesi�n iniciada";
  } catch (err) {
    mostrarAviso(mensajeDeError(err));
    pass.value = ""; pass.focus();
    btn.disabled = false; btn.textContent = "Iniciar sesi�n";
  }
});

$("verPass").addEventListener("click", (e) => {
  const oculto = pass.type === "password";
  pass.type = oculto ? "text" : "password";
  e.currentTarget.textContent = oculto ? "Ocultar" : "Ver";
  e.currentTarget.setAttribute("aria-label", oculto ? "Ocultar contrase�a" : "Mostrar contrase�a");
});

[correo, pass].forEach((el) => el.addEventListener("input", () => {
  el.closest(".campo").classList.remove("invalido");
  $(el === correo ? "errCorreo" : "errPass").textContent = "";
}));

