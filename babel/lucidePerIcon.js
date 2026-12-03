/**
 * Babel plugin (startup perf): `import { Tag, Plus as IconPlus } from 'lucide-react-native'` →
 * `import Tag from 'lucide-react-native/icons/tag'` (+ the same for `export { … } from`).
 *
 * Why: the package entry re-exports ~2,100 icon modules. Any named import from it makes Metro bundle AND run all of
 * them when the importing module is first required — measured 2,110 modules / 3.9 MB of JS on the Overview first frame
 * (2026-12-03). The per-icon subpath (`exports["./icons/*"]` of the package, ESM for Metro, CJS for Jest) loads one file.
 *
 * Names come from the package's own ESM index (aliases like BarChart2 / ChartNoAxesColumnIcon / LucideX map to the same
 * file). Anything else (Icon, createLucideIcon, LucideProvider, types) stays on the package import.
 */
const fs = require('fs');
const path = require('path');

const PKG = 'lucide-react-native';
let cache = null;

/** export name → kebab file name, read once from dist/esm/lucide-react-native.mjs. */
function iconFiles() {
  if (cache) return cache;
  cache = new Map();
  // package.json is not in the package's "exports" → resolve the entry (dist/cjs/…) and step over to dist/esm.
  const index = path.join(path.dirname(require.resolve(PKG)), '..', 'esm', 'lucide-react-native.mjs');
  const src = fs.readFileSync(index, 'utf8');
  const re = /export \{([^}]*)\} from '\.\/icons\/([a-z0-9-]+)\.mjs';/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    for (const part of m[1].split(',')) {
      const alias = /default as (\w+)/.exec(part.trim());
      if (alias) cache.set(alias[1], m[2]);
    }
  }
  return cache;
}

module.exports = function lucidePerIcon({ types: t }) {
  const nameOf = (n) => (n.type === 'StringLiteral' ? n.value : n.name);
  return {
    name: 'lucide-per-icon',
    visitor: {
      ImportDeclaration(p) {
        const node = p.node;
        if (node.source.value !== PKG || node.importKind === 'type') return;
        const files = iconFiles();
        const keep = [];
        const added = [];
        for (const s of node.specifiers) {
          const file = s.type === 'ImportSpecifier' && s.importKind !== 'type' ? files.get(nameOf(s.imported)) : undefined;
          if (!file) {
            keep.push(s);
            continue;
          }
          added.push(t.importDeclaration([t.importDefaultSpecifier(t.identifier(s.local.name))], t.stringLiteral(`${PKG}/icons/${file}`)));
        }
        if (added.length === 0) return;
        if (keep.length) {
          node.specifiers = keep;
          p.insertAfter(added);
        } else {
          p.replaceWithMultiple(added);
        }
      },
      ExportNamedDeclaration(p) {
        const node = p.node;
        if (!node.source || node.source.value !== PKG || node.exportKind === 'type') return;
        const files = iconFiles();
        const keep = [];
        const added = [];
        for (const s of node.specifiers) {
          const file = s.type === 'ExportSpecifier' && s.exportKind !== 'type' ? files.get(nameOf(s.local)) : undefined;
          if (!file) {
            keep.push(s);
            continue;
          }
          added.push(
            t.exportNamedDeclaration(
              null,
              [t.exportSpecifier(t.identifier('default'), t.identifier(nameOf(s.exported)))],
              t.stringLiteral(`${PKG}/icons/${file}`),
            ),
          );
        }
        if (added.length === 0) return;
        if (keep.length) {
          node.specifiers = keep;
          p.insertAfter(added);
        } else {
          p.replaceWithMultiple(added);
        }
      },
    },
  };
};

module.exports.iconFiles = iconFiles;
