# API ANTARE - guia para el frontend

Base: `http://localhost:3000/api`  ·  Formato: JSON  ·  Fechas: `AAAA-MM-DD`  ·  Horas: `HH:MM` (24 h)

## Reglas generales
- Todas las rutas (excepto `/auth/login` y `/salud`) exigen `Authorization: Bearer <token>`.
- Error: `{ "error": "mensaje" }`. En validaciones: `{ "error": "Datos invalidos", "detalles": ["..."] }`.
- Codigos: `400` dato invalido · `401` sin sesion/token vencido (volver al login) · `403` sin permiso ·
  `404` no existe · `409` choca con otro registro (duplicado, en uso, regla de negocio) · `500` error del servidor.
- Roles: `ADMINISTRADOR` (A), `RECEPCIONISTA` (R), `DENTISTA` (D).
- Listas paginadas: `?pagina=1&limite=20` -> `{ "total": n, "pagina": 1, "limite": 20, "datos": [...] }`.
- Dinero: numeros con maximo 2 decimales. Los nombres de campo van en camelCase.

## Resumen de permisos
| Modulo | A | R | D |
|---|---|---|---|
| Pacientes | CRUD | crear/ver/editar | solo ver |
| Citas | CRUD | agendar/ver/editar/cambiar estado | solo las suyas: ver y cambiar estado |
| Tratamientos de una cita | todo | solo ver | asignar y quitar en sus citas |
| Catalogo de tratamientos | CRUD | ver | ver |
| Pagos | CRUD* | registrar y ver | ver los de sus citas |
| Historial clinico | ver | ver | crear/editar (pacientes con cita con el) |
| Dentistas | CRUD | ver | ver |
| Recepcionistas / Usuarios / Reportes | todo | - | - |

\* de un pago solo se puede corregir metodo y concepto; para cambiar la cantidad se elimina y se registra de nuevo.

---
## Autenticacion
**POST /auth/login** `{ "correo": "...", "password": "..." }` -> `{ "token": "...", "usuario": { "correo": "...", "rol": "..." } }`
`401` credenciales incorrectas · `403` cuenta bloqueada (5 intentos fallidos). Token valido 8 h (guardar en `sessionStorage`).
**GET /auth/me** -> datos del token.

## Pacientes (`/pacientes`)
Objeto: `{ id, nombre, apellidoPaterno, apellidoMaterno, edad, telefono, correo, fechaNacimiento }` (la edad la calcula el servidor).
- `GET /pacientes?buscar=&pagina=&limite=` · `GET /pacientes/:id` · `GET /pacientes/:id/expediente`
- `POST /pacientes` y `PUT /pacientes/:id` (A, R): `{ nombre*, apellidoPaterno*, apellidoMaterno, telefono* (10-15 digitos), correo, fechaNacimiento* }`
- `DELETE /pacientes/:id` (A): `409` si tiene citas o historial.
- Expediente: `{ paciente, historial[], citas[], tratamientos[], pagos[], resumen: { totalTratamientos, totalPagado, saldoPendiente } }` (sin contar citas canceladas).

## Citas (`/citas`)
Objeto: `{ idCita, fechaCita, horaCita, estado, motivo, idPaciente, paciente, cedulaDentista, dentista, idRecepcionista, recepcionista }`
Estados: `PENDIENTE`, `CONFIRMADA`, `ATENDIDA`, `CANCELADA`.
- `GET /citas?fecha=&desde=&hasta=&estado=&idPaciente=&cedulaDentista=&pagina=&limite=` (el dentista solo recibe las suyas).
- `GET /citas/:id` -> cita + `tratamientos[]` + `pagos[]` + `resumen { totalTratamientos, totalPagado, saldoPendiente }`.
- `POST /citas` (A, R): `{ fechaCita*, horaCita*, motivo, idPaciente*, cedulaDentista*, estado? (PENDIENTE|CONFIRMADA) }`
  La recepcionista se toma de la sesion. Si agenda un ADMINISTRADOR debe enviar tambien `idRecepcionista*`.
  `409` el dentista ya tiene cita a esa fecha y hora · `400` fecha pasada, paciente o dentista inexistente.
- `PUT /citas/:id` (A, R): mismos campos (reprogramar). Solo citas `PENDIENTE` o `CONFIRMADA` (`409` si no).
- `PATCH /citas/:id/estado` `{ "estado": "CONFIRMADA" }` (A, R, D sus citas).
  Cambios permitidos: PENDIENTE -> CONFIRMADA/ATENDIDA/CANCELADA · CONFIRMADA -> ATENDIDA/CANCELADA. ATENDIDA y CANCELADA son finales (`409`).
- `DELETE /citas/:id` (A): lo normal es cancelar; falla (`409`) si tiene tratamientos o pagos.

### Tratamientos de una cita
- `GET /citas/:id/tratamientos` -> `{ tratamientos: [{ idTratamiento, tipoTratamiento, descripcion, costoAplicado }], total }`
- `POST /citas/:id/tratamientos` (A, D) `{ idTratamiento*, costoAplicado? }` (si se omite el costo se usa el del catalogo) -> `201`. `409` cita cancelada o tratamiento ya asignado.
- `PUT /citas/:id/tratamientos/:idTratamiento` (A) `{ costoAplicado* }`
- `DELETE /citas/:id/tratamientos/:idTratamiento` (A, D): `409` si los pagos ya superarian el nuevo total.

## Catalogo de tratamientos (`/tratamientos`)
Objeto: `{ id, tipoTratamiento, descripcion, caso, costo }`
- `GET /tratamientos?buscar=` · `GET /tratamientos/:id` · `POST` · `PUT /:id` · `DELETE /:id` (escritura: A). Cuerpo: `{ tipoTratamiento*, descripcion, caso, costo* }`. `409` al eliminar si esta en uso.

## Pagos (`/pagos`)
Objeto: `{ idPago, idCita, metodoPago, cantidad, concepto, fechaPago, idPaciente, paciente }`
- `GET /pagos?idCita=&idPaciente=&desde=&hasta=&metodoPago=` -> incluye `sumaCantidades` (suma de todo lo filtrado).
- `POST /pagos` (A, R) `{ idCita*, metodoPago* (Efectivo|Tarjeta|Transferencia), cantidad* (> 0), concepto }`
  `409` si la cita esta cancelada o el pago supera el saldo pendiente (tratamientos - pagos). La fecha es la del servidor.
- `PUT /pagos/:id` (A) `{ metodoPago*, concepto }` · `DELETE /pagos/:id` (A).

## Historial clinico (`/historial`)  - un historial por paciente
Objeto: `{ idHistorial, idPaciente, paciente, diagnostico, alergias, enfermedades, fechaApertura }`
- `GET /historial?idPaciente=` · `GET /historial/:id` (los 3 roles).
- `POST /historial` (solo D) `{ idPaciente*, diagnostico*, alergias, enfermedades }` -> `403` si el paciente no tiene cita con ese dentista, `409` si ya tiene historial (usar PUT).
- `PUT /historial/:id` (solo D) `{ diagnostico*, alergias, enfermedades }`. No hay DELETE.

## Dentistas (`/dentistas`)
Objeto: `{ cedula, especialidad, nombre, apellidoPaterno, apellidoMaterno, correo, telefono }`
- `GET /dentistas?buscar=` · `GET /dentistas/:cedula` (los 3 roles; sirve para elegir dentista al agendar).
- `POST /dentistas` (A): `{ cedula*, nombre*, apellidoPaterno*, apellidoMaterno*, correo*, especialidad, telefono }`
- `PUT /dentistas/:cedula` (A; la cedula no cambia) · `DELETE /dentistas/:cedula` (A): `409` si tiene citas o cuenta.

## Recepcionistas (`/recepcionistas`) - solo A
Objeto: `{ id, nombre, apellidoPaterno, apellidoMaterno, telefono, correo, domicilio, fechaInicioTrabajo, horarioTrabajo }`
- `GET ?buscar=` · `GET /:id` · `POST` · `PUT /:id` · `DELETE /:id`. Obligatorios: `nombre`, `apellidoPaterno`, `correo`.

## Usuarios (`/usuarios`) - solo A
Objeto: `{ id, correo, rol, activo, intentosFallidos, fechaCreacion, ultimoAcceso, cedulaDentista, idRecepcionista, persona }` (nunca incluye la contrasena).
- `GET /usuarios` · `GET /usuarios/:id`
- `POST /usuarios` `{ correo*, password* (8-72), rol*, cedulaDentista?, idRecepcionista? }`
  ADMINISTRADOR sin persona; DENTISTA con `cedulaDentista`; RECEPCIONISTA con `idRecepcionista`.
- `PUT /usuarios/:id` `{ correo*, rol*, cedulaDentista?, idRecepcionista? }`
- `PATCH /usuarios/:id/activo` `{ "activo": true|false }` (desbloquear tambien reinicia los intentos)
- `PATCH /usuarios/:id/password` `{ "password": "..." }` · `DELETE /usuarios/:id`
- Un administrador no puede bloquear, borrar ni cambiar el rol de su propia cuenta.
- Los cambios de rol o bloqueo se notan cuando la persona vuelve a iniciar sesion.

## Reportes (`/reportes`) - solo A
- `GET /reportes/resumen` -> `{ pacientes, dentistas, citasPorEstado[], pacientesAtendidos, citasAtendidas, ingresosTotales, saldoPendienteTotal }`
- `GET /reportes/citas-por-estado?desde=&hasta=` -> `{ datos: [{ estado, total }] }`
- `GET /reportes/ingresos?desde=&hasta=` -> `{ total, datos: [{ mes, metodoPago, numPagos, total }] }`
- `GET /reportes/tratamientos` -> `{ datos: [{ idTratamiento, tipoTratamiento, vecesAplicado, totalFacturado }] }`
- `GET /reportes/saldos-pendientes` -> `{ total, datos: [{ idPaciente, paciente, totalTratamientos, totalPagado, saldoPendiente }] }`
