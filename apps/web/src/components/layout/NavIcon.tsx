import {
  Blocks,
  BookOpen,
  Bell,
  Building2,
  CalendarDays,
  CalendarRange,
  Ellipsis,
  FileText,
  Globe,
  HandHeart,
  Hash,
  HeartHandshake,
  House,
  Mail,
  Network,
  PanelTop,
  ScrollText,
  User,
  UserCog,
  Users,
  Wallet,
  Circle,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/** Pemetaan nama ikon di `navConfig` ke komponen lucide. */
const icons: Record<string, LucideIcon> = {
  house: House,
  mail: Mail,
  'file-text': FileText,
  'calendar-days': CalendarDays,
  ellipsis: Ellipsis,
  network: Network,
  'calendar-range': CalendarRange,
  users: Users,
  'book-open': BookOpen,
  wallet: Wallet,
  'hand-heart': HandHeart,
  'heart-handshake': HeartHandshake,
  bell: Bell,
  'scroll-text': ScrollText,
  user: User,
  'building-2': Building2,
  'panel-top': PanelTop,
  hash: Hash,
  blocks: Blocks,
  'user-cog': UserCog,
  globe: Globe,
}

export function NavIcon({ name, className }: { name: string; className?: string }) {
  const Icon = icons[name] ?? Circle
  return <Icon aria-hidden className={className} />
}
