# Changelog

## 1.2.0

- Compatibilidad con **DSH 0.4**: `engines.dsh` pasa a `^0.4.0-rc.1`
  (`>=0.4.0-rc.1 <0.5.0`).
- El cliente declara el servicio asociado con la sintaxis de DSH 0.4,
  `remote:commands`, en lugar de `remote.commands` (el acceso a
  `ctx.remote.commands` no cambia).
- Verificadas contra DSH 0.4 las superficies que usa el plugin: comando Host
  (`commands.register`), `sessionController.prompt`, `workingDirectory.get`,
  `contextMenus.register` con iconos por clave, `locale.register` y
  `uiWorkspace.openSession` / `connectWorkspace`.

## 1.1.0

- La revisión incorpora el **DAST pasivo** de AiSecBox: exposición https, TLS
  (1.0/1.1 fuera y 1.3 dentro), validez y caducidad del certificado,
  intercambio de claves post-cuánticas (X25519MLKEM768), HSTS y redirección,
  cabeceras (CSP, anti-framing, `X-Content-Type-Options`), banners y flags de
  cookies.
- El carril DAST solo se ejecuta si el plan del proyecto lo permite y está
  activo (`scan_dast` en `allowedTools`, plan `runtime-security`, proyecto con
  dominio). Si el MCP lo deniega, la revisión lo dice y sigue sin ese carril.
- Cada llamada consume 1 de las **5 ejecuciones DAST del mes** por proyecto
  (`dastExecutionsPerMonthPerProject`, mes natural UTC): el brief reutiliza la
  ejecución `dast` completada del mes en curso antes de lanzar otra, no repite
  el carril en la misma revisión y cierra informando de la cuota restante.
- Nuevo `/aisecbox-review --only dast`; el triaje del carril anota los
  FAIL/WARNING (los PASS son informativos y CAA sigue en el carril de dominio).
- El paquete se publica como **`@aisecbox/dsh-audit`** (antes
  `dsh-aisecbox-audit`); la fila del bundle y el module id del cliente usan
  ese mismo nombre.
- La entrada del menú «...» de un workspace pasa a llamarse **Revisar con
  AiSecBox**, igual que la de una conversación.
- Ambas entradas muestran el icono de escudo en el menú.

## 1.0.0

- Primera versión publicable.
- Entrada **Revisar con AiSecBox** en el menú «...» de una conversación y
  **Nueva revisión con AiSecBox** en el de un workspace.
- Comando `/aisecbox-review` con `--only deps|secrets|skills|whois`.
- Brief de revisión con `project_id` y remoto git leídos del checkout, y el
  flujo operativo de AiSecBox: escaneos, triaje, checklist y planes de parche.
