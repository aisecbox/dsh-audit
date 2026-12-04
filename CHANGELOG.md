# Changelog

## Unreleased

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
