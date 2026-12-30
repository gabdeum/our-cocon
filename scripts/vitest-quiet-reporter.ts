import { inspect } from 'node:util';
import type { Reporter, TestModule } from 'vitest/node';

/** Prints nothing when every test passes; otherwise each failure with its error, then a count. */
export default class QuietReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>, unhandledErrors: ReadonlyArray<unknown>) {
    const lines: string[] = [];
    let failed = 0;

    for (const mod of testModules) {
      for (const error of mod.errors()) {
        failed++;
        lines.push(`FAIL ${mod.moduleId}`, `  ${error.message}`);
      }
      // A describe's own beforeAll or afterAll that threw: no test in it is marked failed.
      for (const suite of mod.children.allSuites()) {
        for (const error of suite.errors()) {
          failed++;
          lines.push(`FAIL ${mod.moduleId} > ${suite.fullName} (setup or cleanup)`, `  ${error.message}`);
          const frame = error.stacks?.[0];
          if (frame) lines.push(`  at ${frame.file}:${frame.line}:${frame.column}`);
        }
      }
      for (const test of mod.children.allTests('failed')) {
        failed++;
        lines.push(`FAIL ${mod.moduleId} > ${test.fullName}`);
        for (const error of test.result().errors ?? []) {
          lines.push(`  ${error.message}`);
          if (error.diff) lines.push(error.diff.replace(/^/gm, '    '));
          const frame = error.stacks?.[0];
          if (frame) lines.push(`  at ${frame.file}:${frame.line}:${frame.column}`);
        }
      }
    }
    for (const error of unhandledErrors) {
      failed++;
      // Vitest passes these as plain objects, some without a prototype: String() throws on those.
      const { stack, message } = (error ?? {}) as { stack?: unknown; message?: unknown };
      lines.push(`ERROR ${typeof stack === 'string' ? stack : typeof message === 'string' ? message : inspect(error)}`);
    }

    if (failed > 0) {
      process.stdout.write(`${lines.join('\n')}\n\n${failed} failed\n`);
    }
  }
}
