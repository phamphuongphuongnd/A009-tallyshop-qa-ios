/** S-21 Reports render tests on the §8 sample (light + dark). */
import { useState } from 'react';

import { palettes } from '@/theme';

import { press, render, texts, unmountAll } from '../../payouts/__fixtures__/render';
import { sampleDb } from '../../payouts/__fixtures__/sample';
import { ReportsBody } from '../components/ReportsBody';
import { reportFileName } from '../reportFiles';
import { reportView, type ReportFormat } from '../reportView';

jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});

afterEach(unmountAll);

const noop = () => {};

describe.each<'light' | 'dark'>(['light', 'dark'])('S-21 Reports — %s', (scheme) => {
  it('Willow & Wick · Nov 2026 preview = mockup; file name under Export', async () => {
    const { ww, model } = sampleDb();
    const view = reportView(model([ww]), [ww], { kind: 'month', month: '2026-11' });
    const r = await render(
      <ReportsBody
        view={view}
        shopColor="shopMoss"
        periodKind="month"
        onPeriodKind={noop}
        format="pdf"
        onFormat={noop}
        onShopPress={noop}
        month="2026-11"
        maxMonth="2026-12"
        onMonth={noop}
        onYearPress={noop}
        onExport={noop}
        exporting={false}
        fileName={reportFileName(view, 'pdf')}
      />,
      scheme,
    );
    const json = r.container.toJSON();
    const s = texts(json);
    for (const x of [
      'Shop',
      'Willow & Wick',
      'Period',
      'Month',
      'Year',
      'Format',
      'PDF',
      'CSV – orders',
      'CSV – summary',
      'Nov 2026',
      'Preview · Willow & Wick · Nov 2026',
      '$582.55',
      '−$82.34',
      '−$99.60',
      '−$157.70',
      '−$7.48',
      '−$142.00',
      '−$96.00',
      'Net profit',
      '−$2.57 ▼',
      'Sales tax · collected and paid by Etsy',
      '$40.78',
      'Export',
      'tallyshop-willow-wick-2026-11.pdf',
      'By listing',
      'Cedar & Smoke Candle 12 oz',
      '−$50.21 ▼',
    ])
      expect(s).toContain(x);
    expect(s).not.toContain('By month');
    expect(JSON.stringify(json)).toContain(palettes[scheme].loss);
    expect(JSON.stringify(json)).toContain(palettes[scheme].shopMoss);
  });
});

describe('S-21 choices', () => {
  const { ww, sb, model } = sampleDb();
  const m = model();
  function Harness({ onExport }: { onExport: (f: ReportFormat) => void }) {
    const [format, setFormat] = useState<ReportFormat>('pdf');
    const [kind, setKind] = useState<'month' | 'year'>('month');
    const view = reportView(m, [ww, sb], kind === 'month' ? { kind: 'month', month: '2026-11' } : { kind: 'year', year: 2026 });
    return (
      <ReportsBody
        view={view}
        shopColor={null}
        periodKind={kind}
        onPeriodKind={setKind}
        format={format}
        onFormat={setFormat}
        onShopPress={noop}
        month="2026-11"
        maxMonth="2026-12"
        onMonth={noop}
        onYearPress={noop}
        onExport={() => onExport(format)}
        exporting={false}
        fileName={reportFileName(view, format)}
      />
    );
  }

  it('All shops; Format "CSV – summary" → -summary.csv; Year → By month + 2026 file name', async () => {
    const exp = jest.fn();
    const r = await render(<Harness onExport={exp} />);
    let s = texts(r.container.toJSON());
    expect(s).toContain('Preview · All shops · Nov 2026');
    expect(s).toContain('$98.17');
    expect(s).toContain('tallyshop-all-shops-2026-11.pdf');
    await press(r, 'CSV – summary');
    s = texts(r.container.toJSON());
    expect(s).toContain('tallyshop-all-shops-2026-11-summary.csv');
    await press(r, 'CSV – orders');
    expect(texts(r.container.toJSON())).toContain('tallyshop-all-shops-2026-11.csv');
    await press(r, 'Year');
    s = texts(r.container.toJSON());
    expect(s).toContain('By month');
    expect(s).toContain('tallyshop-all-shops-2026.csv');
    expect(s).toContain('Preview · All shops · 2026');
    await press(r, 'Export');
    expect(exp).toHaveBeenCalledWith('csvOrders');
  });

  it('a month without orders: "No orders in this period."', async () => {
    const view = reportView(model([ww]), [ww], { kind: 'month', month: '2026-08' });
    const r = await render(
      <ReportsBody
        view={view}
        shopColor="shopMoss"
        periodKind="month"
        onPeriodKind={noop}
        format="pdf"
        onFormat={noop}
        onShopPress={noop}
        month="2026-11"
        maxMonth="2026-12"
        onMonth={noop}
        onYearPress={noop}
        onExport={noop}
        exporting={false}
        fileName={reportFileName(view, 'pdf')}
      />,
    );
    expect(texts(r.container.toJSON())).toContain('No orders in this period.');
  });
});
