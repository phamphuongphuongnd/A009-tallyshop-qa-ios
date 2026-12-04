/**
 * Tallyshop UI kit (design/tallyshop/design-system: ui-kit.css + components/*.md). Gallery: /dev/gallery (dev builds).
 * Every component reads colours from `useTheme()`; nothing is hard-coded per theme. See README.md for props.
 */
export { Txt, type TxtProps } from './Txt';
export * from './icons';
export { haptics } from './haptics';
export { Button, Fab, FocusRing, IconButton, TextButton, type ButtonProps, type ButtonState, type ButtonVariant } from './Button';
export { Delta, EstTag, Money, type MoneySize, type MoneyTone } from './Money';
export { StatusChip, chipLabel, type ChipKind } from './StatusChip';
export { Card, Footer, KeyValue, ListGroup, ListRow, Overline, SectionHeader, type CardVariant, type ListRowProps } from './Card';
export { StatGrid, StatTile } from './StatTile';
export { ListingCard, ListingThumb, type ListingCardProps } from './ListingCard';
export { Waterfall, waterfallBars, type WaterfallBar, type WaterfallStep } from './Waterfall';
export { RoasBar, roasScale } from './RoasBar';
export { AppHeader, HEADER_PILL_MAX_SCALE, NavBar, type HeaderShop } from './AppHeader';
export { TABS, TabBarPreview, TabIcon, TabLabel, useTabBarOptions } from './TabBar';
export {
  TAB_LABEL_MAX_SCALE,
  TAB_LABEL_MIN,
  TAB_LABEL_SIDE,
  estimateWidestAtBase,
  tabBarHeight,
  tabLabelFont,
  type TabLabelFont,
} from './tabLabel';
export {
  FieldShell,
  MoneyField,
  PercentField,
  TextField,
  type FieldState,
  type MoneyFieldProps,
  type PercentFieldProps,
  type TextFieldProps,
} from './Field';
export {
  DateField,
  DateRangeField,
  MonthField,
  MonthGrid,
  clampIso,
  dateToIso,
  isoToDate,
  rangeOrderError,
  type DateFieldProps,
  type DateRangeFieldProps,
  type MonthFieldProps,
} from './DateField';
export { SegmentedControl, Switch, type Segment } from './Selection';
export { EmptyState, ErrorCard, ReminderCard, Skeleton, SkeletonCard, SuccessCard } from './Feedback';
export {
  ConfirmDialog,
  DialogCard,
  DiscardDialog,
  Sheet,
  SheetSurface,
  SnackbarHost,
  SnackbarView,
  hideSnackbar,
  showSnackbar,
  useDiscardGuard,
  useSnackbarOffset,
  type DialogCardProps,
  type SnackbarOptions,
} from './Overlays';
export { LockScreen, type UnlockMethod } from './LockScreen';
export { SheetRoute } from './SheetRoute';
export { useSoftSheetGuard, type SoftSheetGuardOptions } from './softSheetGuard';
export { SHEET_FULL_FONT_SCALE, sheetRouteOptions, type SheetRouteOptions } from './sheetOptions';
export { KeyboardDoneBar, isNumericKeyboardType, setNumericKeypad, useKeyboardShown, useNumericKeypad } from './keyboardBar';
export { Content } from './Content';
export { MINUS, WORD_JOINER, formatDate, glueSign, formatMoney, formatMonth, formatPercent, formatRoas, moneyA11y, monthName } from './format';
export {
  MAX_CENTS,
  cleanDecimalTyping,
  editHundredths,
  formatMoneyField,
  formatPercentField,
  parseMoney,
  parsePercent,
} from './fieldInput';
export { STACK_FONT_SCALE, TOUCH_MIN, atLeastScale, headerScrollsWithList, segmentsStacked, stackRows, statColumns, useLayoutInfo } from './layout';
