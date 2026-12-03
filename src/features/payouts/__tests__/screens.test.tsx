/** S-17 / S-18 render tests on the §8 sample (light + dark). */
import { act } from 'react';

import { GUIDE_LINKS, getArticle } from '@/features/guide/articles';
import { palettes } from '@/theme';

import { emptyShop, sampleDb } from '../__fixtures__/sample';
import { labels, press, render, texts, typeInto, unmountAll } from '../__fixtures__/render';
import { DepositForm, type DepositFormValues } from '../components/DepositForm';
import { PayoutsBody } from '../components/PayoutsBody';
import { saveDeposit } from '../depositService';
import { loadModel } from '../loadModel';
import { allShopsPayoutsView, shopPayoutsView } from '../payoutsView';

// PayoutsBody uses the shared shell (@/features/shell → @/state → @/db/client): same test DB as the 2C screen tests.
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb() };
});
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));

afterEach(unmountAll);

const NOV_END = '2026-11-30';

describe.each<'light' | 'dark'>(['light', 'dark'])('S-17 Payouts — %s', (scheme) => {
  it('Willow & Wick: hero $31.13 est., + / − table, #3415 partly, deposits', async () => {
    const { ww, model } = sampleDb();
    const view = shopPayoutsView(model([ww]), ww, { asOf: NOV_END, today: '2026-12-02' });
    const r = await render(<PayoutsBody view={view} onDepositPress={() => {}} onOrderPress={() => {}} />, scheme);
    const json = r.container.toJSON();
    const s = texts(json);
    for (const x of [
      'Held by Etsy',
      'est.',
      '$31.13',
      'Estimated payouts − Etsy charges − deposits since Nov 1, 2026',
      'Opening balance',
      '$0.00',
      '+$400.61',
      '−$142.00',
      'Etsy charges (overheads)',
      '−$10.00',
      '−$7.48',
      '−$210.00',
      'Orders not paid out yet',
      '#3415 · Nov 24',
      'Partly paid out',
      '$8.28',
      'of $20.93 left',
      '#3416 · Nov 26',
      '$22.85',
      'Deposits',
      '+ Add deposit',
      'Nov 24',
      '$120.00',
      'Import deposits CSV',
      'payment reserve',
    ])
      expect(s).toContain(x);
    expect(s).not.toContain('Etsy may have taken more');
    // "+$400.61" in the profit colour.
    expect(JSON.stringify(json)).toContain(palettes[scheme].profit);
    expect(labels(json)).toEqual(expect.arrayContaining(['Held by Etsy, $31.13', 'Deposit Nov 24, $120.00', 'Order #3415 · Nov 24, Partly paid out, $8.28 left']));
  });

  it('All shops: one row per shop + Total held $104.87', async () => {
    const { ww, sb, model } = sampleDb();
    const view = allShopsPayoutsView(model(), [ww, sb], { asOf: NOV_END });
    const onShop = jest.fn();
    const r = await render(<PayoutsBody view={view} shopColors={{ [ww]: 'shopMoss', [sb]: 'shopClay' }} onShopPress={onShop} />, scheme);
    const s = texts(r.container.toJSON());
    for (const x of ['Held by Etsy · All shops', '$104.87', 'Willow & Wick', '$31.13', 'Second Bloom Vintage', '$73.74', '1 partly paid · 1 held', 'Total held'])
      expect(s).toContain(x);
    expect(JSON.stringify(r.container.toJSON())).toContain(palettes[scheme].shopClay);
    await press(r, 'Second Bloom Vintage');
    expect(onShop).toHaveBeenCalledWith(sb);
  });
});

describe('S-17 states and actions', () => {
  it('Held < 0: red −$18.87 ▼ and the yellow card', async () => {
    const { db, ww, model } = sampleDb();
    saveDeposit(db, { shopId: ww, depositDate: '2026-11-28', amountCents: 5000 });
    const r = await render(<PayoutsBody view={shopPayoutsView(model([ww]), ww, { asOf: NOV_END })} />);
    const s = texts(r.container.toJSON());
    expect(s).toContain('−$18.87 ▼');
    expect(s).toContain("Etsy may have taken more than this app knows about (ads, labels, fees). If your balance can't cover fees, Etsy charges your card.");
  });

  it('empty: "No orders to track yet" + "Payouts start from Dec 1, 2026." + Change start date', async () => {
    const { db } = sampleDb();
    const shop = emptyShop(db, 'Fresh Shop', '2026-12-01');
    const onChange = jest.fn();
    const view = shopPayoutsView(loadModel(db, [shop.id], '2026-12'), shop.id, { asOf: '2026-12-02' });
    const r = await render(<PayoutsBody view={view} onChangeStart={onChange} />);
    const s = texts(r.container.toJSON());
    expect(s).toContain('No orders to track yet');
    expect(s).toContain('Payouts start from Dec 1, 2026.');
    await press(r, 'Change start date');
    expect(onChange).toHaveBeenCalled();
  });

  it('taps: order row, deposit row, add, import, delete action', async () => {
    const { ww, model } = sampleDb();
    const view = shopPayoutsView(model([ww]), ww, { asOf: NOV_END, today: '2026-12-02' });
    const cb = { onOrderPress: jest.fn(), onDepositPress: jest.fn(), onAddDeposit: jest.fn(), onImportDeposits: jest.fn(), onDeleteDeposit: jest.fn() };
    const guide = { label: 'Why Etsy holds your money', onPress: jest.fn() };
    const r = await render(<PayoutsBody view={view} {...cb} guide={guide} />);
    // Guide link under the reserve note.
    expect(texts(r.container.toJSON())).toContain('Why Etsy holds your money');
    await press(r, 'Why Etsy holds your money');
    expect(guide.onPress).toHaveBeenCalled();
    await press(r, view.notPaidOut[0].title);
    expect(cb.onOrderPress).toHaveBeenCalledWith(view.notPaidOut[0].orderId);
    await press(r, 'Deposit Nov 24, $120.00');
    expect(cb.onDepositPress).toHaveBeenCalledWith(view.deposits[0]);
    await press(r, '+ Add deposit');
    expect(cb.onAddDeposit).toHaveBeenCalled();
    await press(r, 'Import deposits CSV');
    expect(cb.onImportDeposits).toHaveBeenCalled();
    // Screen-reader action "Delete deposit" on the row (same as the swipe).
    const row = r.container.queryAll((i) => Array.isArray(i.props.accessibilityActions))[0];
    row.props.onAccessibilityAction({ nativeEvent: { actionName: 'swipeAction' } });
    expect(cb.onDeleteDeposit).toHaveBeenCalledWith(view.deposits[0]);
  });
});

describe('S-17 guide link', () => {
  it('points at the held-money article', () => {
    expect(GUIDE_LINKS['S-17']).toBe('held-money');
    expect(getArticle(GUIDE_LINKS['S-17'])?.title).toBe('Why Etsy holds your money');
  });
});

describe('S-18 Deposit form', () => {
  const base: DepositFormValues = { shopId: 1, depositDate: '2026-11-24', amountCents: null, note: '' };

  it('Date + Amount + Note (optional); Save with no amount shows the amount error', async () => {
    const { db, ww } = sampleDb();
    const r = await render(
      <DepositForm
        initial={{ ...base, shopId: ww }}
        editing={false}
        shops={[]}
        onSave={(v, allow) => saveDeposit(db, { ...v, amountCents: v.amountCents ?? 0 }, { allowDuplicate: allow, today: '2026-12-02' })}
      />,
    );
    const s = texts(r.container.toJSON());
    for (const x of ['Date', 'Nov 24, 2026', 'Amount', 'Note', '(optional)', 'Save']) expect(s).toContain(x);
    expect(s).not.toContain('Delete');
    await press(r, 'Save');
    expect(texts(r.container.toJSON())).toContain('Enter an amount above $0.00.');
  });

  it('duplicate → yellow card + "Add another" → saved', async () => {
    const { db, ww } = sampleDb();
    const onSave = jest.fn((v: DepositFormValues & { shopId: number }, allow: boolean) =>
      saveDeposit(db, { ...v, amountCents: v.amountCents ?? 0 }, { allowDuplicate: allow, today: '2026-12-02' }),
    );
    const r = await render(<DepositForm initial={{ ...base, shopId: ww, amountCents: 12000 }} editing={false} shops={[]} onSave={onSave} />);
    await press(r, 'Save');
    const s = texts(r.container.toJSON());
    expect(s).toContain('A $120.00 deposit on Nov 24 already exists. Add another?');
    expect(s).toContain('Add another');
    await press(r, 'Add another');
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ shopId: ww, amountCents: 12000 }), true);
    expect(onSave.mock.results.at(-1)?.value.kind).toBe('saved');
  });

  it('a new amount clears the duplicate question; dirty is reported', async () => {
    const { db, ww } = sampleDb();
    const dirty = jest.fn();
    const r = await render(
      <DepositForm
        initial={{ ...base, shopId: ww, amountCents: 12000 }}
        editing
        shops={[]}
        onDirtyChange={dirty}
        onDelete={() => {}}
        onSave={(v, allow) => saveDeposit(db, { ...v, amountCents: v.amountCents ?? 0 }, { allowDuplicate: allow })}
      />,
    );
    expect(texts(r.container.toJSON())).toContain('Delete');
    await press(r, 'Save');
    expect(texts(r.container.toJSON())).toContain('already exists');
    await typeInto(r, (p) => p.keyboardType === 'decimal-pad', '121');
    expect(texts(r.container.toJSON())).not.toContain('already exists');
    expect(dirty).toHaveBeenLastCalledWith(true);
    await typeInto(r, (p) => p.placeholder === 'e.g. weekly deposit', 'weekly');
    expect(dirty).toHaveBeenLastCalledWith(true);
  });

  it('B-107: with submitRef the form has no Save button; the header calls submit, duplicate reaches the header', async () => {
    const { db, ww } = sampleDb();
    const submitRef: { current: (() => void) | null } = { current: null };
    const onDuplicate = jest.fn();
    const r = await render(
      <DepositForm
        initial={{ ...base, shopId: ww, amountCents: 12000 }}
        editing={false}
        shops={[]}
        submitRef={submitRef}
        onDuplicateChange={onDuplicate}
        onSave={(v, allow) => saveDeposit(db, { ...v, amountCents: v.amountCents ?? 0 }, { allowDuplicate: allow, today: '2026-12-02' })}
      />,
    );
    expect(texts(r.container.toJSON())).not.toContain('Save');
    expect(submitRef.current).toBeInstanceOf(Function);
    await act(async () => submitRef.current?.());
    expect(onDuplicate).toHaveBeenLastCalledWith(true);
    expect(texts(r.container.toJSON())).toContain('already exists');
    expect(texts(r.container.toJSON())).not.toContain('Add another?Add another');
  });

  it('All shops: "Which shop?" first, then the form', async () => {
    const r = await render(
      <DepositForm
        initial={{ ...base, shopId: null }}
        editing={false}
        shops={[
          { id: 1, name: 'Willow & Wick', color: 'shopMoss' },
          { id: 2, name: 'Second Bloom Vintage', color: 'shopClay' },
        ]}
        onSave={jest.fn()}
      />,
    );
    expect(texts(r.container.toJSON())).toContain('Which shop?');
    await press(r, 'Second Bloom Vintage');
    const s = texts(r.container.toJSON());
    expect(s).not.toContain('Which shop?');
    expect(s).toContain('Amount');
  });
});
