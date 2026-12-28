# @aisecbox/dsh-audit

[![npm](https://img.shields.io/npm/v/@aisecbox/dsh-audit)](https://www.npmjs.com/package/@aisecbox/dsh-audit)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![dsh](https://img.shields.io/badge/dsh-%5E0.4.0--rc.1-0b7285)](https://github.com/deepseek-ai/dsh)

Complemento (bundle) para [DeepSeek Harness](https://github.com/deepseek-ai/dsh)
que añade la revisión de seguridad de **AiSecBox** a la app: escanear, triar,
anotar en la checklist compartida, aplicar parches de dependencias y resumir.
Incluye el **DAST pasivo** (cabeceras, TLS, certificado, intercambio post-cuántico
y cookies) cuando el plan del proyecto lo permite; es un carril con cuota
mensual, así que reutiliza el informe del mes antes de gastarla.

Repositorio: [`aisecbox/dsh-audit`](https://github.com/aisecbox/dsh-audit).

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
/aisecbox-review --only dast     solo DAST pasivo (consume cuota del plan)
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
7. **DAST pasivo** (solo si el plan lo incluye y hay dominio): reutiliza la
   ejecución del mes si ya existe; si no, `scan_dast` sin argumentos. Comprueba
   exposición https, certificado, TLS (1.0/1.1 fuera, 1.3 dentro), intercambio
   de claves post-cuánticas, HSTS y redirección, cabeceras (CSP, anti-framing,
   `X-Content-Type-Options`), banners y cookies. **Cada llamada consume 1 de las
   5 del mes** (`dastExecutionsPerMonthPerProject`).
8. **Triaje**: `get_findings` → `triage_findings` (`dry_run` primero) →
   `annotate_findings`; sin `false_positive` sin evidencia. En DAST los PASS no
   se anotan y CAA va en el carril de dominio.
9. **Checklist**: tarea en `manage_checklist` antes de remediar, completada con
   `resolution` al terminar.
10. **Parches**: `get_patch_plan` → `patch apply --dry-run` → aplicar →
    refrescar lockfile → reescanear.
11. **Resumen** y commit solo cuando lo pidas.

## Requisitos

- `aisecbox-cli` en el `PATH` de la sesión, con sesión iniciada (`aisecbox-cli
  init`) y el proyecto dado de alta.
- Las tools del MCP AiSecBox montadas en el perfil (`AiSecBox.cve_scan_vulnerabilities`,
  `scan_secrets`, `scan_skills`, `analyze_whois`, `scan_dast`,
  `get_latest_executions`, `get_findings`, `triage_findings`,
  `annotate_findings`, `manage_checklist`, `get_patch_plan`).
- Para el carril DAST, el plan del proyecto debe incluir el beneficio
  `scan_dast` (plan `runtime-security`, categoría `security-tools`) y el
  proyecto tener dominio: el gateway solo lo añade a `allowedTools` en ese caso.
  Si no está, la tool responde que no está autorizada y la revisión sigue sin
  ese carril.
- El `project_id` en `.aisecbox/project.json` (o `AISECBOX_PROJECT`). Si no
  está, el agente te lo pide: el complemento nunca lo inventa. Ese directorio
  es local: ya está en `.gitignore` y no debe committearse, porque solo ata este
  checkout a un proyecto de AiSecBox.
- Docker, solo para la lane de secretos.
- DSH 0.4: `^0.4.0-rc.1` (`>=0.4.0-rc.1 <0.5.0`; lo declara `engines.dsh`).

## Límites

- Es una revisión operativa, no un informe formal de una skill como `security-audit`
  de CloudFlare con sus artefactos y validadores…
- El DAST es **pasivo y con cuota**: el plan da 5 ejecuciones por proyecto y mes
  natural UTC y cada llamada consume una, así que la revisión completa reutiliza
  la ejecución del mes en curso antes de lanzar otra. No es un DAST activo: no
  hay crawl, fuzzing, inyección ni enumeración de subdominios, y no sondea
  puertos fuera de 80/443.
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
node scripts/brief-smoke.mjs      # imprime el brief que recibe el agente
node scripts/client-smoke.mjs     # monta el cliente y prueba los menús y el comando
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
