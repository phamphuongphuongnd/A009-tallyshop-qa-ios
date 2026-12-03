/**
 * Babel plugin (production only): drops `console.log / info / debug` statements from the app's own code (src/, app/).
 * console.warn / console.error stay (error reporting), node_modules are untouched, and src/backup/trace.ts keeps its
 * `[tallyshop-perf]` lines (2E B-17 backup trace, B-20 startup trace in src/services/startupTrace.ts) until they are
 * turned off. Dev builds and Jest keep every console call (caller.isDev is not false there).
 */
const path = require('path');

const DROP = new Set(['log', 'info', 'debug']);
const KEEP_FILES = [path.join('src', 'backup', 'trace.ts'), path.join('src', 'services', 'startupTrace.ts')];

module.exports = function stripConsole() {
  return {
    name: 'strip-console',
    visitor: {
      ExpressionStatement(p, state) {
        const caller = state.file.opts.caller;
        if (!caller || caller.isDev !== false) return;
        const file = state.file.opts.filename || '';
        if (file.includes('node_modules') || KEEP_FILES.some((k) => file.endsWith(k))) return;
        const e = p.node.expression;
        if (
          e.type === 'CallExpression' &&
          e.callee.type === 'MemberExpression' &&
          e.callee.object.type === 'Identifier' &&
          e.callee.object.name === 'console' &&
          e.callee.property.type === 'Identifier' &&
          DROP.has(e.callee.property.name)
        ) {
          p.remove();
        }
      },
    },
  };
};
