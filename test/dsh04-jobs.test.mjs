import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@deepseek-ai/dsh-tools') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export function defineTool(def){return def;}',
      }
    }
    return nextResolve(specifier, context)
  },
})

test('xcode_build_test supports background execution via optional DSH 0.4 ctx.jobs', async () => {
  const { apply } = await import('../lib/index.js')
  const registeredTools = new Map()
  const startedJobs = []

  const ctx = {
    effect(fn) {
      const d = fn()
      return typeof d === 'function' ? d : () => {}
    },
    inject(deps, cb) {
      if (deps.includes('jobs')) {
        cb({
          jobs: {
            start(spec) {
              startedJobs.push(spec)
              const hooks = spec.run({
                id: 'xcode-build-1',
                append() {},
                updateProgress() {},
              })
              hooks.cancel('test-cleanup')
              return 'xcode-build-1'
            },
          },
          effect(fn) {
            return fn()
          },
        })
      }
    },
    tools: {
      register(tool) {
        registeredTools.set(tool.name, tool)
        return () => { registeredTools.delete(tool.name) }
      },
    },
    workingDirectory: {
      async ensure() {
        return process.cwd()
      },
    },
  }

  const dispose = apply(ctx, { autoSyncSkills: false })
  try {
    const buildTool = registeredTools.get('xcode_build_test')
    assert.ok(buildTool, 'xcode_build_test should be registered')
    assert.equal(buildTool.parameters.background.type, 'boolean')

    const res = await buildTool.execute(
      { action: 'build', background: true },
      { agent: { id: 'sess-xcode-1' }, callId: 'call-1', rootCallId: 'call-1' },
    )
    assert.equal(res.state, 'queued')
    assert.equal(res.jobId, 'xcode-build-1')
    assert.equal(startedJobs.length, 1)
    assert.equal(startedJobs[0].kind, 'xcode-build')
    assert.equal(startedJobs[0].owner, 'sess-xcode-1')
  } finally {
    await dispose()
  }
})
