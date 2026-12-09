import type { ComponentType } from 'react';
import {
  Activity,
  BookOpen,
  Camera,
  ChefHat,
  Download,
  HelpCircle,
  Settings,
  Stethoscope,
  Target,
  User,
  UtensilsCrossed,
} from 'lucide-react';
import { useSyncStatus } from '@/sync/status';
import { Link } from '@tanstack/react-router';
import { ListGroup, ListRowContent } from '@/ui/Card';
import { PageHeader } from '@/ui/PageHeader';
import { SyncBadge, getSyncBadgeCopy } from '@/ui/SyncBadge';
import type { MoreLinkContribution, MoreLinkGroup } from './contributions';
import { PhoneAddMenu } from './PhoneAddMenu';
import { useAppRegistry } from './registry';
import { ShellLink } from './Shell';

interface StaticMoreItem {
  readonly id: string;
  readonly group: MoreLinkGroup;
  readonly title: string;
  readonly defaultSubtitle?: string;
  readonly to: string;
  readonly icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  readonly order: number;
}

const STATIC_MORE_ITEMS: readonly StaticMoreItem[] = [
  // Tracking & Library
  {
    id: 'more.body',
    group: 'tracking',
    title: 'Body & Weight',
    defaultSubtitle: 'Weigh-ins, trend and measurements',
    to: '/body',
    icon: Activity,
    order: 10,
  },
  {
    id: 'more.photos',
    group: 'tracking',
    title: 'Progress Photos',
    defaultSubtitle: 'On this device only',
    to: '/body/photos',
    icon: Camera,
    order: 20,
  },
  {
    id: 'more.targets',
    group: 'tracking',
    title: 'Targets & Check-in',
    defaultSubtitle: 'Energy, macros and weekly review',
    to: '/targets',
    icon: Target,
    order: 30,
  },
  {
    id: 'more.foods',
    group: 'tracking',
    title: 'Custom Foods',
    to: '/food/library/foods',
    icon: BookOpen,
    order: 40,
  },
  {
    id: 'more.recipes',
    group: 'tracking',
    title: 'Recipes',
    to: '/food/library/recipes',
    icon: ChefHat,
    order: 50,
  },
  {
    id: 'more.meals',
    group: 'tracking',
    title: 'Saved Meals',
    to: '/food/library/meals',
    icon: UtensilsCrossed,
    order: 60,
  },
  // Account & Data
  {
    id: 'more.account',
    group: 'account',
    title: 'Account & Sync',
    to: '/account',
    icon: User,
    order: 10,
  },
  {
    id: 'more.data',
    group: 'account',
    title: 'Export & Import',
    defaultSubtitle: 'JSON, CSV and photos',
    to: '/data',
    icon: Download,
    order: 20,
  },
  // App
  {
    id: 'more.settings',
    group: 'app',
    title: 'Settings',
    defaultSubtitle: 'Units, diary and training',
    to: '/settings',
    icon: Settings,
    order: 10,
  },
  {
    id: 'more.about',
    group: 'app',
    title: 'About & Licences',
    defaultSubtitle: 'Privacy and data attributions',
    to: '/about',
    icon: HelpCircle,
    order: 20,
  },
  {
    id: 'more.diagnostics',
    group: 'app',
    title: 'Diagnostics',
    defaultSubtitle: 'Storage, sync queue and logs',
    to: '/diagnostics',
    icon: Stethoscope,
    order: 30,
  },
];

function ContributedMoreRow({ item }: { readonly item: MoreLinkContribution }) {
  const dynamicSubtitle = item.useSubtitle ? item.useSubtitle() : null;
  return (
    <ShellLink
      to={item.to}
      className="block no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
    >
      <ListRowContent
        title={item.title}
        {...(dynamicSubtitle ? { subtitle: dynamicSubtitle } : {})}
        showChevron
      />
    </ShellLink>
  );
}

/**
 * `/more` hub (D1 `ia.md` §1.2, `screens/today.md` Route 3).
 * Always renders at every viewport width (single column on mobile, 2-column grouped grid on desktop).
 */
export function MoreHub() {
  const syncStatus = useSyncStatus();
  const syncCopy = getSyncBadgeCopy(syncStatus);
  const registry = useAppRegistry();

  const extraByGroup = (group: MoreLinkGroup) =>
    registry.moreLinks.filter((link) => link.group === group);

  const renderGroup = (group: MoreLinkGroup, heading: string) => {
    const staticItems = STATIC_MORE_ITEMS.filter((item) => item.group === group);
    const contributedItems = extraByGroup(group);
    return (
      <ListGroup title={heading}>
        {staticItems.map((item) => {
          const Icon = item.icon;
          const subtitle =
            item.id === 'more.account' ? syncCopy.desktopLabel : item.defaultSubtitle;
          return (
            <ShellLink
              key={item.id}
              to={item.to}
              className="block no-underline motion-safe:transition-colors hover:bg-surface-interactive-hover"
            >
              <ListRowContent
                title={item.title}
                {...(subtitle ? { subtitle } : {})}
                leadingIcon={<Icon className="h-5 w-5" aria-hidden="true" />}
                showChevron
              />
            </ShellLink>
          );
        })}
        {contributedItems.map((item) => (
          <ContributedMoreRow key={item.id} item={item} />
        ))}
      </ListGroup>
    );
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title="More"
        sticky
        statusHideOnDesktop
        status={
          <div className="flex items-center gap-1">
            <SyncBadge
              status={syncStatus}
              compact
              linkTo="/account"
              className="h-[44px] w-[44px] shrink-0 justify-center gap-0! px-0! [&>span]:hidden"
            />
            <Link
              to="/settings"
              aria-label="Settings"
              className={[
                'inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[8px] text-fg',
                'hover:bg-surface-interactive-hover',
              ].join(' ')}
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </Link>
            <PhoneAddMenu />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 p-4 lg:grid-cols-2 lg:items-start lg:p-6">
        {renderGroup('tracking', 'Tracking & Library')}
        <div className="flex flex-col gap-6">
          {renderGroup('account', 'Account & Data')}
          {renderGroup('app', 'App')}
        </div>
      </div>
    </div>
  );
}
