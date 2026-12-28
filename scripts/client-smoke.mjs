/**
 * Smoke test for the browser half: loads client.js with a minimal module
 * loader and a fake Cordis context, then exercises both context-menu actions
 * through the shared Host command.
 *
 * Guards the DSH 0.4 associated service key (`remote:commands`) and the
 * context-menu / command contract without a browser or a DSH installation.
 */

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = readFileSync(join(root, 'client.js'), 'utf8')

let loaded
const sandbox = {
  window: { __ModuleLoader__: { load(entry) { loaded = entry } } },
  console,
  Promise,
  Error,
  Object,
  String,
  Array,
}
vm.runInNewContext(source, sandbox, { filename: 'client.js' })
if (loaded === undefined) throw new Error('client.js did not register a module')
if (loaded.id !== '@aisecbox/dsh-audit') throw new Error(`unexpected module id: ${loaded.id}`)

const React = { createElement: (...args) => ({ type: 'element', args }) }
const clientModule = loaded.factory((name) => {
  if (name === 'react') return React
  throw new Error(`unexpected module import: ${name}`)
})

const declaredInject = clientModule.inject
if (!declaredInject.includes('remote:commands')) throw new Error('missing remote:commands injection')
if (declaredInject.some((key) => /^remote\./.test(key))) throw new Error('legacy dotted remote key in inject')

const menus = []
const registrations = { locale: [], icons: [] }
const calls = { execute: [], open: [], connect: [] }
const ctx = {
  effect(run) {
    const dispose = run()
    return dispose
  },
  locale: {
    register(ns, dicts) {
      registrations.locale.push([ns, dicts])
      return () => {}
    },
    bind(ns) {
      return (key) => `${ns}.${key}`
    },
  },
  slots: {
    inject(_hole, fn) {
      return fn()
    },
    register(options) {
      if (options.name === 'contextMenu.icon') registrations.icons.push(options.key)
      return () => {}
    },
  },
  contextMenus: {
    register(contribution) {
      menus.push(contribution)
      return () => {}
    },
  },
  remote: {
    commands: {
      async execute(sessionId, line, attachments) {
        calls.execute.push({ sessionId, line, attachments })
        return { commandId: 'cmd-1', result: { kind: 'success', text: 'ok' } }
      },
    },
  },
  uiWorkspace: {
    openSession(id) {
      calls.open.push(id)
    },
    async connectWorkspace(id) {
      calls.connect.push(id)
      return 'session-new'
    },
  },
}
clientModule.apply(ctx)

const review = menus.find((menu) => menu.id === 'aisecbox-audit.review-session')
const workspace = menus.find((menu) => menu.id === 'aisecbox-audit.review-workspace')
if (review === undefined || workspace === undefined) throw new Error('context menu actions were not registered')

const sessionActions = review.resolve({ sessionId: 'session-1', displayTitle: 'test' })
const workspaceActions = workspace.resolve({ workspaceId: 'workspace-1', displayTitle: 'test' })
if (sessionActions.length !== 1 || workspaceActions.length !== 1) throw new Error('unexpected context menu action count')

await sessionActions[0].run()
await workspaceActions[0].run()

if (calls.open[0] !== 'session-1') throw new Error('session action did not reveal the session')
if (calls.connect[0] !== 'workspace-1') throw new Error('workspace action did not open a session in the workspace')
if (calls.open[1] !== 'session-new') throw new Error('workspace action did not reveal the new session')

const executed = calls.execute.map((call) => [call.sessionId, call.line, call.attachments.length])
const expected = [['session-1', '/aisecbox-review', 0], ['session-new', '/aisecbox-review', 0]]
if (JSON.stringify(executed) !== JSON.stringify(expected)) {
  throw new Error(`unexpected command executions: ${JSON.stringify(executed)}`)
}
if (!registrations.locale.some(([ns, dicts]) => ns === 'aisecboxAudit' && dicts.en !== undefined && dicts.es !== undefined)) {
  throw new Error('locale dictionaries were not registered')
}
if (!registrations.icons.includes('aisecbox-audit.review')) throw new Error('review icon was not registered')

console.log('client-smoke: ok')
