import {
  BookOpen,
  Briefcase,
  Bus,
  Calendar,
  CreditCard,
  Gamepad2,
  Heart,
  Landmark,
  Receipt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Tag,
  User,
  Utensils,
  Wallet,
  Banknote,
  type LucideIcon,
} from 'lucide-react';
import type { WalletKind } from '../types';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  bus: Bus,
  receipt: Receipt,
  'shopping-bag': ShoppingBag,
  heart: Heart,
  gamepad: Gamepad2,
  'credit-card': CreditCard,
  briefcase: Briefcase,
  sparkles: Sparkles,
  wallet: Wallet,
  user: User,
  book: BookOpen,
  calendar: Calendar,
  tag: Tag,
};

export const CATEGORY_ICON_OPTIONS = Object.keys(CATEGORY_ICON_MAP);

export const CATEGORY_COLOR_OPTIONS = [
  '#39d353',
  '#2bbac5',
  '#58a6ff',
  '#a371f7',
  '#f97316',
  '#d29922',
  '#f85149',
  '#8b949e',
];

export function CategoryIcon({ name, size = 15, color }: { name?: string; size?: number; color?: string }) {
  const Icon = (name && CATEGORY_ICON_MAP[name]) || Tag;
  return <Icon size={size} color={color} />;
}

export function WalletKindIcon({ kind, size = 16 }: { kind: WalletKind; size?: number }) {
  if (kind === 'bank') return <Landmark size={size} />;
  if (kind === 'ewallet') return <Smartphone size={size} />;
  return <Banknote size={size} />;
}

export const WALLET_KIND_LABEL: Record<WalletKind, string> = {
  cash: 'Tunai',
  bank: 'Bank',
  ewallet: 'E-Wallet',
};
