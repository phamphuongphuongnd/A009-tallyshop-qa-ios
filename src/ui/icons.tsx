import type { ComponentType } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

/**
 * Line icons of the mockup (24 grid, 2 px stroke, round caps — Lucide style) mapped to lucide-react-native.
 * Screens import icons from here so the set stays the mockup's. Default stroke 2 (design-system README).
 */
export {
  ChartNoAxesColumn as IconOverview,
  Tag as IconListings,
  ReceiptText as IconOrders,
  Megaphone as IconAds,
  Wallet as IconPayouts,
  Plus as IconPlus,
  ChevronDown as IconChevronDown,
  ChevronRight as IconChevronRight,
  ChevronLeft as IconBack,
  Settings as IconSettings,
  Layers as IconAllShops,
  Check as IconCheck,
  TriangleAlert as IconWarning,
  X as IconClose,
  Undo2 as IconRefund,
  Clock as IconClock,
  CircleAlert as IconError,
  Upload as IconImport,
  ScanFace as IconFaceId,
  Fingerprint as IconFingerprint,
  Search as IconSearch,
  Store as IconShop,
  Calendar as IconCalendar,
  Trash2 as IconTrash,
  Lock as IconLock,
  Box as IconArchive,
  Camera as IconCamera,
  FileText as IconFile,
  Share2 as IconShare,
  Download as IconDownload,
  Bell as IconBell,
  Shield as IconShield,
  ShieldCheck as IconShieldCheck,
  Eye as IconEye,
  EyeOff as IconEyeOff,
  Pencil as IconEdit,
  Info as IconInfo,
  BookOpen as IconGuide,
  Sun as IconAppearance,
  Moon as IconDark,
  GripVertical as IconDrag,
  Ellipsis as IconMore,
} from 'lucide-react-native';

/** Any icon taking color + size (lucide icons and the ones below fit). */
export type IconComponent = ComponentType<{ color?: string; size?: number; strokeWidth?: number }>;

/** Filled ▼ of the "Losing money" chip (mockup draws a solid triangle, not a line icon). */
export function IconLoss({ color = '#000', size = 24 }: { color?: string; size?: number; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 18 4 6h16z" fill={color} />
    </Svg>
  );
}

/**
 * App mark (AppIcon.md): moss tile with four cream tally strokes crossed by one diagonal — the count of sales,
 * crossed off. Same drawing as design/tallyshop/logo/app-icon.svg (viewBox 40).
 */
export function AppMark({ size = 72, radius, tile, ink }: { size?: number; radius?: number; tile: string; ink: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect width={40} height={40} rx={((radius ?? size / 4) / size) * 40} fill={tile} />
      <Path d="M10 9v22M16 9v22M22 9v22M28 9v22M6 27 33 13" stroke={ink} strokeWidth={3.4} strokeLinecap="round" fill="none" />
    </Svg>
  );
}
