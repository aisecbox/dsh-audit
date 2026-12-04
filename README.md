# @aisecbox/dsh-audit

[![npm](https://img.shields.io/npm/v/@aisecbox/dsh-audit)](https://www.npmjs.com/package/@aisecbox/dsh-audit)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![dsh](https://img.shields.io/badge/dsh-%3E%3D0.2.0%20%3C0.3.0-0b7285)](https://github.com/deepseek-ai/dsh)

Complemento (bundle) para [DeepSeek Harness](https://github.com/deepseek-ai/dsh)
que añade la revisión de seguridad de **AiSecBox** a la app: escanear, triar,
anotar en la checklist compartida, aplicar parches de dependencias y resumir.

Repositorio: [`aisecbox/dsh-audit`](https://github.com/aisecbox/dsh-audit). Se
publica en npm como `@aisecbox/dsh-audit`: el nombre sin scope `dsh-audit` ya
está ocupado por otro plugin del ecosistema, y el scope deja claro de quién es.

Responde al flujo que ya se seguía a mano en los proyectos `saas-*`:

## Instalación

```sh
dsh plugin --profile <perfil> add @aisecbox/dsh-audit
```

Sustituye `<perfil>` por el perfil que uses (`desktop`, `web`, el que sea).
También funciona desde este repositorio, sin pasar por npm:

```sh
dsh plugin --profile <perfil> add github:aisecbox/dsh-audit
```

El paquete es JavaScript plano, sin `prepare` ni scripts de build, así que la
instalación desde GitHub no pide `allowBuilds`. Reinicia DSH si el perfil ya
estaba abierto; el cliente web necesita además recargar la página.

Desinstalar:

```sh
dsh plugin --profile <perfil> remove @aisecbox/dsh-audit
```

## Dónde aparece

El menú **«...»** de la barra lateral gana una entrada en dos sitios, con la
misma etiqueta y el icono de escudo:

| Sitio | Etiqueta | Qué hace |
| --- | --- | --- |
| Menú «...» de una conversación | **Revisar con AiSecBox** | Abre esa conversación y le pasa el brief de revisión como prompt normal. |
| Menú «...» de un workspace | **Revisar con AiSecBox** | Abre una conversación nueva en ese proyecto y lanza la revisión ahí. |

Ambas entradas ejecutan el mismo comando que puedes escribir a mano:

```text
/aisecbox-review                 revisión completa
/aisecbox-review --only deps     solo dependencias/CVEs
/aisecbox-review --only secrets  solo secretos
/aisecbox-review --only skills   solo skills y MCP
/aisecbox-review --only whois    solo dominio (WHOIS y correo)
```

El complemento **no** ejecuta los escaneos por su cuenta: prepara el brief con el
contexto del proyecto y lo admite como un prompt de usuario en la conversación.
El agente hace el trabajo con `aisecbox-cli` y las tools del MCP AiSecBox, con
el modelo y el modo de permisos de esa conversación.

## Qué incluye el brief

1. **Preflight**: repo, `aisecbox-cli`, `whoami` y credenciales; nunca lee
   `.env*`.
2. **`aisecbox-cli extract tech`** para registrar el ecosistema.
3. **Dependencias**: `scan dependencies` → `cve_scan_vulnerabilities`.
4. **Skills/MCP**: `scan skills` → `scan_skills`; los LP3 se corrigen con el
   bloque `permissions` del `SKILL.md` y se reescanea.
5. **Secretos** (si hay Docker): `scan secrets --show-output-inline` →
   `scan_secrets`, con los valores enmascarados.
6. **Dominio**: `whois <dominio>` → `analyze_whois`; pregunta antes si el
   dominio usa correo y no acepta dominios de terceros.
7. **Triaje**: `get_findings` → `triage_findings` (`dry_run` primero) →
   `annotate_findings`; sin `false_positive` sin evidencia.
8. **Checklist**: tarea en `manage_checklist` antes de remediar, completada con
   `resolution` al terminar.
9. **Parches**: `get_patch_plan` → `patch apply --dry-run` → aplicar →
   refrescar lockfile → reescanear.
10. **Resumen** y commit solo cuando lo pidas.

## Requisitos

- `aisecbox-cli` en el `PATH` de la sesión, con sesión iniciada (`aisecbox-cli
  init`) y el proyecto dado de alta.
- Las tools del MCP AiSecBox montadas en el perfil (`AiSecBox.cve_scan_vulnerabilities`,
  `scan_secrets`, `scan_skills`, `analyze_whois`, `get_findings`,
  `triage_findings`, `annotate_findings`, `manage_checklist`, `get_patch_plan`).
- El `project_id` en `.aisecbox/project.json` (o `AISECBOX_PROJECT`). Si no
  está, el agente te lo pide: el complemento nunca lo inventa. Ese directorio
  es local: ya está en `.gitignore` y no debe committearse, porque solo ata este
  checkout a un proyecto de AiSecBox.
- Docker, solo para la lane de secretos.
- DSH `>=0.2.0 <0.3.0` (lo declara `engines.dsh`).

## Límites

- Es una revisión operativa, no el informe formal de la skill `security-audit`
  con sus artefactos y validadores; si quieres ese contrato, pídelo aparte.
- Las entradas del menú dependen del servicio de menús contextuales y del
  comando del Host: si el bundle está desactivado, no aparecen ni el comando ni
  las entradas.
- El plugin no pinta UI propia: usa los menús del host, así que hereda su
  presentación, teclado y temas.
- Desactivar el bundle quita las entradas y el comando; no toca el proyecto
  escaneado.

## Desarrollo

Sin dependencias ni build:

```sh
node --check index.js
node --check client.js
node scripts/check-manifest.mjs   # contrato del bundle, assets y metadatos
npm pack --dry-run                # qué se publica
```

El workflow [validate](.github/workflows/validate.yml) ejecuta esas comprobaciones
en cada push y pull request.

Publicar: crea un GitHub Release con un tag `vX.Y.Z` que coincida con la versión
de `package.json`. El workflow [publish](.github/workflows/publish.yml) comprueba
el tag, repite los checks y publica en npm con provenance (un pre-release va al
dist-tag `next`). Necesita el secreto `NPM_TOKEN` del repositorio: un token
granular con permiso de escritura sobre `@aisecbox` y bypass de 2FA.

Prueba local en un perfil desechable:

```sh
dsh plugin --profile demo add .
dsh plugin --profile demo add @aisecbox/dsh-audit   # desde npm, en un perfil real
```

## Licencia

Apache-2.0. Ver [LICENSE](LICENSE).
