/**
 * Host half of `@aisecbox/dsh-audit`.
 *
 * One operation, two callers: the `/aisecbox-review` command builds the
 * AiSecBox review brief from the Session's own working directory and admits it
 * as an ordinary user prompt on that Session. The conversation and workspace
 * "..." menus call this same command through `ctx.remote.commands.execute`, so
 * the menu action and a typed `/aisecbox-review` cannot drift apart.
 *
 * The command only prepares and submits work; the review itself (scans, triage,
 * checklist, patch plans) is carried out by the agent with `aisecbox-cli` and
 * the AiSecBox MCP tools.
 *
 * The passive DAST lane is the one scan the brief does not drive through
 * `aisecbox-cli`: it is metered (5 executions per project and month), so the
 * brief reuses the month's completed execution when it exists and only spends
 * quota when the project's plan grants `scan_dast`.
 */

import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

export const inject = ['commands']

/** The human command, shared by the menu entries and by typed invocation. */
const COMMAND_NAME = 'aisecbox-review'

/** Lane names accepted by `--only`. */
const LANES = new Set(['deps', 'secrets', 'skills', 'whois', 'dast'])

/**
 * Read the AiSecBox project id bound to a checkout.
 * `.aisecbox/project.json` is what the CLI and the scans bind to, so it wins
 * over the process environment; a missing or unreadable file simply yields no
 * id and the brief asks the agent for it instead of inventing one.
 * @param {string} cwd - Session working directory.
 * @returns {Promise<string | undefined>} the project UUID, when declared.
 */
async function readProjectId(cwd) {
  try {
    const raw = await readFile(join(cwd, '.aisecbox', 'project.json'), 'utf8')
    const parsed = JSON.parse(raw)
    const id = parsed?.project_id
    return typeof id === 'string' && id.trim().length > 0 ? id.trim() : undefined
  } catch {
    const fromEnv = process.env.AISECBOX_PROJECT
    return typeof fromEnv === 'string' && fromEnv.trim().length > 0 ? fromEnv.trim() : undefined
  }
}

/**
 * Best-effort origin URL from the checkout's git config.
 * Read-only and dependency-free: the brief only needs a hint, so a checkout
 * without git simply reports no remote.
 * @param {string} cwd - Session working directory.
 * @returns {Promise<string | undefined>} the configured `origin` URL.
 */
async function readRemote(cwd) {
  try {
    const config = await readFile(join(cwd, '.git', 'config'), 'utf8')
    const match = /\[remote "origin"\][^[]*?\burl\s*=\s*(.+)/u.exec(config) ?? /\burl\s*=\s*(.+)/u.exec(config)
    const url = match?.[1]?.trim()
    return url !== undefined && url.length > 0 ? url : undefined
  } catch {
    return undefined
  }
}

/**
 * Parse `--only <lane>` from the command's raw input.
 * @param {string} rawInput - Text following the command name.
 * @returns {{ only: string | undefined, error?: string }} the selected lane, or a usage error.
 */
function parseOnly(rawInput) {
  const text = String(rawInput ?? '')
  const match = /(?:^|\s)--only(?:=|\s+)([a-z]+)(?=\s|$)/u.exec(text)
  if (match === null) {
    if (/(?:^|\s)--only(?=\s|$)/u.test(text)) {
      return { only: undefined, error: '`--only` necesita una lane: deps, secrets, skills, whois o dast.' }
    }
    return { only: undefined }
  }
  const lane = match[1]
  if (!LANES.has(lane)) {
    return { only: undefined, error: `Lane desconocida "${lane}". Usa deps, secrets, skills, whois o dast.` }
  }
  return { only: lane }
}

/** Lane-specific opening instruction for a focused review. */
const LANE_BRIEFS = {
  deps: 'Céntrate solo en dependencias/CVEs: escaneo, triaje de los hallazgos de la ejecución y plan de parches.',
  secrets: 'Céntrate solo en secretos: escaneo, triaje de los hallazgos y rotación de lo que quede expuesto.',
  skills: 'Céntrate solo en skills y configuración MCP: escaneo, corrección de los LP3 y triaje de lo demás.',
  whois: 'Céntrate solo en el dominio: WHOIS (y correo si aplica) y triaje de los hallazgos de dominio.',
  dast: 'Céntrate solo en el DAST pasivo: reutiliza la ejecución del mes si ya existe, si no lanza `scan_dast` (y solo si el plan del proyecto lo incluye), y tria las filas FAIL/WARNING; las PASS no se anotan.',
}

/**
 * Build the review brief handed to the agent.
 * The steps are the operational loop used on the saas projects: preflight,
 * ecosystem extraction, the five scan lanes (the passive DAST one only when the
 * project's plan grants it and reusing the month's execution), triage with the
 * shared checklist, and dependency patches; it deliberately does not replace a
 * formal `security-audit` report with its own artifact contract.
 * @param {object} context - Detected Session context.
 * @param {string | undefined} context.projectId - Resolved AiSecBox project id.
 * @param {string} context.cwd - Session working directory.
 * @param {string | undefined} context.remote - Detected git origin.
 * @param {string | undefined} context.only - One lane, when `--only` was passed.
 * @returns {string} the prompt text.
 */
function buildBrief({ projectId, cwd, remote, only }) {
  const lines = [
    'Revisa con AiSecBox la seguridad de este proyecto. Es una revisión operativa (escaneos, triaje, checklist y parches), no un informe formal salvo que te lo pida.',
    '',
    'Contexto detectado por el complemento:',
    `- Directorio: ${cwd}`,
    `- Remoto git: ${remote ?? 'no detectado'}`,
    `- project_id: ${projectId ?? 'NO ENCONTRADO (pregúntame el UUID; no lo inventes)'}`,
  ]
  if (only !== undefined) lines.push(`- Alcance: solo ${only}`, '', LANE_BRIEFS[only])

  lines.push('', 'Orden de trabajo:')
  let step = 0
  /** Append one numbered step, so a focused lane keeps a contiguous count. */
  const push = (text) => {
    step += 1
    lines.push(`${step}. ${text}`)
  }

  push('Preflight: `git rev-parse --show-toplevel`, `command -v aisecbox-cli`, `aisecbox-cli whoami`. Si falta el CLI o las credenciales, para y dímelo; no inspecciones `.env*`. Usa el project_id de arriba o, si no aparece, el de `.aisecbox/project.json` / `AISECBOX_PROJECT`.')
  push('`aisecbox-cli extract tech` para registrar el ecosistema antes del primer escaneo.')
  if (only === undefined || only === 'deps') {
    push('Dependencias: `aisecbox-cli scan dependencies` y pasa su salida o UUID a la tool del MCP AiSecBox `cve_scan_vulnerabilities`.')
  }
  if (only === undefined || only === 'skills') {
    push('Skills y MCP: `aisecbox-cli scan skills` → `scan_skills`. Los LP3 (missing permissions) se corrigen añadiendo el bloque `permissions` al frontmatter del `SKILL.md` y reescaneando; el resto, clasifícalo como real o falso positivo con evidencia.')
  }
  if (only === undefined || only === 'secrets') {
    push('Secretos (solo con Docker disponible): `aisecbox-cli scan secrets --show-output-inline` → `scan_secrets`. Enmascara cualquier valor en notas, resumen y diff.')
  }
  if (only === undefined || only === 'whois') {
    push('Dominio: identifica el dominio del proyecto y ejecuta `aisecbox-cli whois <dominio>` → `analyze_whois`. Pregúntame si el dominio usa correo antes de pasarlo como `email_in_use`. Nunca escanees dominios de terceros.')
  }
  if (only === undefined || only === 'dast') {
    push('DAST pasivo (solo si el plan lo incluye y el proyecto tiene dominio): antes de gastar cuota, `get_latest_executions` y, si ya hay una ejecución `dast` COMPLETED del mes en curso, reutiliza su informe en vez de lanzar otra (salvo que te pida un análisis nuevo). Si no la hay, `scan_dast` sin argumentos: sondea el dominio principal y el resto de dominios del proyecto. Comprueba exposición https, validez y caducidad del certificado, versiones TLS (1.0/1.1 fuera, 1.3 dentro), intercambio de claves post-cuánticas (X25519MLKEM768), HSTS y redirección a https, cabeceras (Content-Security-Policy, anti-framing, X-Content-Type-Options), banners y flags de cookies. Cada llamada consume 1 de las 5 ejecuciones DAST del mes (mes natural UTC): no la repitas en la misma revisión, no sondees dominios de terceros y no uses `curl`/`nmap`/`whois` locales para «completar» el informe. Si el MCP responde que `scan_dast` no está autorizado para el proyecto, el plan no incluye el carril: dilo y sigue sin él, no intentes activarlo tú. Después lee `quota` y di cuántas quedan («quedan N ejecuciones este mes»); si el bloque falta, no inventes la cifra.')
  }
  const triage = 'Triaje: `get_findings` por ejecución → `triage_findings` (primero `dry_run: true` para ver los grupos) → `annotate_findings`. No marques `false_positive` sin evidencia; si dudas, `needs_review`.'
  push(only === undefined || only === 'dast'
    ? `${triage} En DAST las filas PASS son informativas y no se anotan: tria los FAIL y WARNING (y los UNKNOWN que haya que revisar). CAA no es DAST: se informa en \`analyze_whois\`.`
    : triage)
  if (only === undefined || only === 'deps' || only === 'secrets' || only === 'skills' || only === 'dast') {
    push('Remediación: antes de tocar código, dependencias o la configuración de despliegue crea la tarea en `manage_checklist` con `finding_id` y `execution_id`; al terminar complétala con `resolution` y anota `remediated`.')
  }
  if (only === undefined || only === 'deps') {
    push('Parches: `get_patch_plan` → `aisecbox-cli patch apply --dry-run --message \'<plan_url>\'` → aplicar → refrescar el lockfile con el gestor del repo → reescanear.')
  }
  push('Cierra con un resumen: qué se anotó, qué queda pendiente, la postura DAST si la hubo (cabeceras, TLS, post-cuántico, cuota restante), qué credenciales hay que rotar y qué ficheros cambiaron. No hagas commit hasta que te lo pida.')

  lines.push('', 'Reglas: no subas secretos, no escanees terceros y no inventes IDs ni resultados.')

  return lines.join('\n')
}

/**
 * Register the command that the menu entries and the composer share.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.commands.register({
    name: COMMAND_NAME,
    description: 'Lanza la revisión de seguridad de AiSecBox en esta sesión: CVEs de dependencias, secretos, skills/MCP, WHOIS y DAST pasivo (si el plan lo incluye y gastando su cuota mensual); después triaje, checklist y planes de parche.',
    input: { hint: '[--only deps|secrets|skills|whois|dast]' },
    recordInput: false,
    async handler(invocation) {
      const session = invocation.agent.session
      const controller = ctx.get('sessionController')
      if (controller === undefined || typeof controller.prompt !== 'function') {
        return { kind: 'error', text: 'La revisión con AiSecBox necesita el servicio Session Controller, que no está compuesto en este perfil.' }
      }
      const { only, error } = parseOnly(invocation.rawInput)
      if (error !== undefined) return { kind: 'error', text: error }

      const directory = ctx.get('workingDirectory')
      let cwd = session.meta?.cwd ?? ''
      try {
        if (directory !== undefined) cwd = directory.get(session)
      } catch {
        // Fall back to the header's directory when the service refuses this Session.
      }
      if (cwd.length === 0) {
        return { kind: 'error', text: 'Esta sesión no tiene directorio de trabajo, así que la revisión no tiene nada que escanear.' }
      }

      const [projectId, remote] = await Promise.all([readProjectId(cwd), readRemote(cwd)])
      const text = buildBrief({ projectId, cwd, remote, only })
      try {
        await controller.prompt({
          requestId: randomUUID(),
          sessionId: session.id,
          mode: 'queue',
          content: [{ type: 'text', text }],
        }, invocation.signal)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { kind: 'error', text: `No se pudo iniciar la revisión con AiSecBox: ${message}` }
      }
      return {
        kind: 'success',
        text: only === undefined
          ? 'Revisión con AiSecBox iniciada: dependencias, secretos, skills, dominio y DAST pasivo (si el plan lo incluye); después triaje, checklist y parches.'
          : `Revisión con AiSecBox iniciada solo para ${only}.`,
      }
    },
  }), `aisecbox-audit /${COMMAND_NAME}`)
}
