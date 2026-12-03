/* Startup Babel plugins: lucide per-icon imports, production console stripping. */
const { transformSync } = require('@babel/core');
const path = require('path');

const lucide = require('../lucidePerIcon');
const strip = require('../stripConsole');

const run = (code, plugins, opts = {}) =>
  transformSync(code, {
    babelrc: false,
    configFile: false,
    filename: opts.filename || path.join(__dirname, 'x.tsx'),
    caller: opts.caller || { name: 'metro', isDev: false },
    parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins,
  }).code;

describe('lucidePerIcon', () => {
  it('knows the icon files, aliases included', () => {
    const files = lucide.iconFiles();
    expect(files.size).toBeGreaterThan(1000);
    expect(files.get('Tag')).toBe('tag');
    expect(files.get('ChartNoAxesColumn')).toBe('chart-no-axes-column');
    expect(files.get('BarChart2')).toBe('chart-no-axes-column');
    expect(files.get('Icon')).toBeUndefined();
  });

  it('rewrites named imports to one module per icon and keeps the rest', () => {
    const out = run("import { Tag, Plus as Add, Icon, type LucideProps } from 'lucide-react-native';", [lucide]);
    expect(out).toContain('import Tag from "lucide-react-native/icons/tag";');
    expect(out).toContain('import Add from "lucide-react-native/icons/plus";');
    expect(out).toContain("import { Icon, type LucideProps } from 'lucide-react-native';");
  });

  it('rewrites re-exports (src/ui/icons.tsx)', () => {
    const out = run("export { ChartNoAxesColumn as IconOverview, Tag as IconListings } from 'lucide-react-native';", [lucide]);
    expect(out).toContain('export { default as IconOverview } from "lucide-react-native/icons/chart-no-axes-column";');
    expect(out).toContain('export { default as IconListings } from "lucide-react-native/icons/tag";');
    expect(out).not.toMatch(/from ['"]lucide-react-native['"]/);
  });

  it('per-icon modules resolve and are components (CJS under Jest)', () => {
    const Tag = require('lucide-react-native/icons/tag').default;
    expect(Tag).toBeTruthy();
    expect(Tag.displayName || Tag.name).toMatch(/Tag/);
  });
});

describe('stripConsole', () => {
  const code = "console.log('a'); console.info('b'); console.debug('c'); console.warn('d'); console.error('e');";

  it('drops log / info / debug from app code in production, keeps warn / error', () => {
    const out = run(code, [strip], { filename: path.join('D:', 'app', 'src', 'x.ts') });
    expect(out).not.toMatch(/console\.(log|info|debug)/);
    expect(out).toContain("console.warn('d')");
    expect(out).toContain("console.error('e')");
  });

  it('keeps everything in dev, in Jest, in node_modules and in the perf trace', () => {
    expect(run(code, [strip], { caller: { name: 'metro', isDev: true } })).toContain("console.log('a')");
    expect(run(code, [strip], { caller: { name: 'babel-jest' } })).toContain("console.log('a')");
    expect(run(code, [strip], { filename: path.join('x', 'node_modules', 'y', 'z.js') })).toContain("console.log('a')");
    expect(run(code, [strip], { filename: path.join('x', 'src', 'backup', 'trace.ts') })).toContain("console.log('a')");
    expect(run(code, [strip], { filename: path.join('x', 'src', 'services', 'startupTrace.ts') })).toContain("console.log('a')");
  });
});
