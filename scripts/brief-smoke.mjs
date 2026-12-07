/**
 * Smoke test for the review brief: mounts the Host half on a fake profile and
 * prints the prompt it hands to the agent, so the copy can be reviewed without
 * a DSH session (and without touching the network or a real project).
 *
 * Usage: node scripts/brief-smoke.mjs [--only <lane>]
 */

import { apply } from '../index.js'

const laneIndex = process.argv.indexOf('--only')
const only = laneIndex === -1 ? undefined : process.argv[laneIndex + 1]
const rawInput = laneIndex === -1 ? '' : (only === undefined ? '--only' : `--only ${only}`)

let prompt
const registered = []
const ctx = {
  effect(run) {
    return run()
  },
  get(name) {
    if (name === 'workingDirectory') return { get: () => process.cwd() }
    if (name === 'sessionController') {
      return {
        async prompt(request) {
          prompt = request.content[0].text
        },
      }
    }
    return undefined
  },
  commands: {
    register(definition) {
      registered.push(definition)
      return () => {}
    },
  },
}

apply(ctx)

const definition = registered[0]
if (definition === undefined) throw new Error('the command was not registered')

const result = await definition.handler({
  agent: { session: { id: 'smoke-session', meta: { cwd: process.cwd() } } },
  rawInput,
  signal: undefined,
})

if (result.kind === 'error') {
  console.error(`handler error: ${result.text}`)
  process.exit(1)
}

process.stdout.write(`${result.text}\n\n--- brief ---\n\n${prompt}\n`)
