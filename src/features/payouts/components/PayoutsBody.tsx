/**
 * S-17 Payouts content (mockup 11-payouts.png): pure presentation of `PayoutsView` — the screen passes callbacks.
 * One shop: hero "Held by Etsy" + est. + the "+ / −" table · yellow card when Held < 0 · Orders not paid out yet
 * (oldest first) · Deposits (newest first, swipe to delete) · Import deposits CSV · reserve note.
 * All shops: hero total + one row per shop + "Total held".
 */
import { StyleSheet, View } from 'react-native';

import type { Id } from '@/engine';
import { SwipeRow } from '@/features/shell';
import { t } from '@/i18n';
import { font, useTheme, type ShopColor } from '@/theme';
import {
  Button,
  Card,
  EmptyState,
  EstTag,
  IconImport,
  IconPayouts,
  IconWarning,
  KeyValue,
  ListGroup,
  ListRow,
  Money,
  SectionHeader,
  TextButton,
  Txt,
} from '@/ui';

import { PAGE_MORE, type AllShopsPayoutsView, type DepositRow, type NotPaidOutRow, type PayoutLine, type PayoutsView, type ShopPayoutsView } from '../payoutsView';
import { useStagedRender } from './useStagedRender';

export interface PayoutsBodyProps {
  view: PayoutsView;
  /** Dot colour of each shop (All shops rows). */
  shopColors?: Record<string, ShopColor>;
  onOrderPress?: (orderId: Id) => void;
  onDepositPress?: (row: DepositRow) => void;
  onDeleteDeposit?: (row: DepositRow) => void;
  onAddDeposit?: () => void;
  onImportDeposits?: () => void;
  /** "Show N more" under a long list (B-11: only the first rows are built). */
  onShowMoreOrders?: () => void;
  onShowMoreDeposits?: () => void;
  onShopPress?: (shopId: Id) => void;
  /** Empty state "Change start date" (S-02 Track payouts from). */
  onChangeStart?: () => void;
  /** Guide article "Why Etsy holds your money" (S-25a, `GUIDE_LINKS['S-17']`) — link under the reserve note. */
  guide?: { label: string; onPress: () => void };
}

export function PayoutsBody(props: PayoutsBodyProps) {
  const { view } = props;
  if (view.empty) {
    return <EmptyState icon={IconPayouts} title={view.empty.title} body={view.empty.body} primary={{ label: view.empty.action, onPress: () => props.onChangeStart?.() }} />;
  }
  return view.kind === 'shop' ? <ShopBody {...props} view={view} /> : <AllBody {...props} view={view} />;
}

function HeroLabel({ text }: { text: string }) {
  return (
    <View style={styles.heroLabel}>
      <Txt variant="label" color="inkMuted">
        {text}
      </Txt>
      <EstTag />
    </View>
  );
}

function NegativeCard({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Card variant="warn">
      <View style={styles.warnRow} accessible accessibilityRole="alert">
        <IconWarning color={colors.warnInk} size={20} strokeWidth={2} />
        <Txt style={[font(400, 14.5, 20), styles.grow, { color: colors.ink }]}>{text}</Txt>
      </View>
    </Card>
  );
}

function ReserveNote({ text, guide }: { text: string; guide?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.noteBox}>
      <Txt variant="caption" color="inkMuted" style={styles.note}>
        {text}
      </Txt>
      {guide ? <TextButton label={guide.label} size="sm" onPress={guide.onPress} /> : null}
    </View>
  );
}

function LineValue({ line }: { line: PayoutLine }) {
  const { colors } = useTheme();
  if (line.total) return <Money cents={line.cents} size="row" tone="plain" label={line.label} />;
  const color = line.key === 'estimatedPayouts' && line.cents > 0 ? colors.profit : colors.ink;
  return <Txt style={[font(400, 14.5, 20), { color, fontVariant: ['tabular-nums'] }]}>{line.text}</Txt>;
}

function ShopBody({
  view,
  onOrderPress,
  onDepositPress,
  onDeleteDeposit,
  onAddDeposit,
  onImportDeposits,
  onShowMoreOrders,
  onShowMoreDeposits,
  guide,
}: PayoutsBodyProps & { view: ShopPayoutsView }) {
  // B-11: hero + "+ / −" table on the first frame, orders the next, deposits and the rest after that.
  const stage = useStagedRender(2);
  return (
    <>
      <Card>
        <HeroLabel text={t('payouts:s17.heldByEtsy')} />
        <Money cents={view.heldCents} size="hero" label={t('payouts:s17.heldByEtsy')} />
        <Txt variant="caption" color="inkMuted" style={styles.explain}>
          {view.explanation}
        </Txt>
        <View style={styles.table}>
          {view.lines.map((l, i) => (
            <KeyValue key={l.key} first={i === 0} label={l.label} total={l.total} value={<LineValue line={l} />} />
          ))}
        </View>
      </Card>

      {view.negativeCard ? <NegativeCard text={view.negativeCard} /> : null}

      {stage >= 1 && view.notPaidOut.length > 0 ? (
        <>
          <SectionHeader title={t('payouts:s17.notPaidOut')} />
          <ListGroup>
            {view.notPaidOut.map((o) => (
              <OrderRow key={String(o.orderId)} row={o} onPress={onOrderPress ? () => onOrderPress(o.orderId) : undefined} />
            ))}
          </ListGroup>
          <ShowMore shown={view.notPaidOut.length} total={view.notPaidOutCount} onPress={onShowMoreOrders} />
        </>
      ) : null}

      {stage >= 2 ? (
        <DepositsSection
          view={view}
          onDepositPress={onDepositPress}
          onDeleteDeposit={onDeleteDeposit}
          onAddDeposit={onAddDeposit}
          onImportDeposits={onImportDeposits}
          onShowMoreDeposits={onShowMoreDeposits}
          guide={guide}
        />
      ) : null}
    </>
  );
}

function DepositsSection({
  view,
  onDepositPress,
  onDeleteDeposit,
  onAddDeposit,
  onImportDeposits,
  onShowMoreDeposits,
  guide,
}: PayoutsBodyProps & { view: ShopPayoutsView }) {
  return (
    <>
      <SectionHeader title={t('payouts:s17.deposits')} action={`+ ${t('payouts:s17.addDeposit')}`} onAction={onAddDeposit} />
      {view.deposits.length > 0 ? (
        <ListGroup>
          {view.deposits.map((d) => (
            <SwipeRow key={String(d.id)} actionLabel={t('payouts:s17.deleteDeposit')} destructive onAction={() => onDeleteDeposit?.(d)}>
              <ListRow
                title={d.dateLabel}
                subtitle={d.subtitle || undefined}
                value={d.amountText}
                onPress={onDepositPress ? () => onDepositPress(d) : undefined}
                accessibilityLabel={t('payouts:s17.depositA11y', { date: d.dateLabel, amount: d.amountText })}
              />
            </SwipeRow>
          ))}
        </ListGroup>
      ) : null}
      <ShowMore shown={view.deposits.length} total={view.depositsCount} onPress={onShowMoreDeposits} />
      <Button label={t('payouts:s17.importDeposits')} variant="secondary" icon={IconImport} onPress={onImportDeposits} />

      <ReserveNote text={view.reserveNote} guide={guide} />
    </>
  );
}

/** "Show 50 more" (or fewer at the end) while part of a list is not built yet. */
function ShowMore({ shown, total, onPress }: { shown: number; total: number; onPress?: () => void }) {
  if (shown >= total || !onPress) return null;
  return <TextButton label={t('payouts:s17.showMore', { count: Math.min(PAGE_MORE, total - shown), total })} onPress={onPress} />;
}

function OrderRow({ row, onPress }: { row: NotPaidOutRow; onPress?: () => void }) {
  const subtitle = row.refunded ? `${row.statusLabel} · ${t('payouts:s17.refunded')}` : row.statusLabel;
  return (
    <ListRow
      title={row.title}
      subtitle={subtitle}
      onPress={onPress}
      accessibilityLabel={t('payouts:s17.orderA11y', { title: row.title, status: subtitle, left: row.leftText })}
      value={
        // One text node per row (nested spans), no wrapper View — B-11 fewer views per row.
        <Txt style={[font(700, 15, 20), styles.right, { fontVariant: ['tabular-nums'] }]}>
          {row.leftText}
          {row.ofText ? (
            <Txt style={font(400, 12.5, 17)} color="inkMuted">
              {` ${row.ofText}`}
            </Txt>
          ) : null}
        </Txt>
      }
    />
  );
}

function AllBody({ view, shopColors, onShopPress, guide }: PayoutsBodyProps & { view: AllShopsPayoutsView }) {
  const { colors } = useTheme();
  return (
    <>
      <Card>
        <HeroLabel text={t('payouts:s17.heldAllShops')} />
        <Money cents={view.heldCents} size="hero" label={t('payouts:s17.heldAllShops')} />
      </Card>
      {view.negativeCard ? <NegativeCard text={view.negativeCard} /> : null}
      <ListGroup>
        {view.rows.map((r) => (
          <ListRow
            key={String(r.shopId)}
            leading={<View style={[styles.dot, { backgroundColor: colors[shopColors?.[String(r.shopId)] ?? 'shopMoss'] }]} />}
            title={r.name}
            subtitle={r.detail}
            value={<Money cents={r.heldCents} size="row" label={r.name} />}
            onPress={onShopPress ? () => onShopPress(r.shopId) : undefined}
          />
        ))}
        <ListRow title={view.totalLabel} total value={<Money cents={view.heldCents} size="row" tone="plain" label={view.totalLabel} />} />
      </ListGroup>
      <ReserveNote text={view.reserveNote} guide={guide} />
    </>
  );
}

const styles = StyleSheet.create({
  heroLabel: { flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: 2 },
  explain: { marginTop: 4 },
  table: { marginTop: 10 },
  warnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  noteBox: { alignItems: 'flex-start', gap: 2 },
  note: { paddingHorizontal: 4 },
  right: { textAlign: 'right' },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 4 },
});
