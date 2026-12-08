'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  User,
  Settings,
  CreditCard,
  History,
  FileText,
  Shield,
  ShieldCheck,
  Building,
  ChevronRight,
  Users,
  Gift,
  Image,
  BarChart2,
  CloudDownload,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useUserRole } from '@/lib/hooks/useUserRole';
import { apiClient } from '@/lib/services/api.client';
import { InstallSettingsButton } from '@/components/pwa/InstallSettingsButton';
import { useOnlineStatus } from '@/lib/hooks/pwa/useOnlineStatus';
import { useIsRouteCached } from '@/lib/hooks/pwa/useIsRouteCached';
import { useToast } from '@/lib/hooks/useToast';
import { showGlobalToast } from '@/lib/contexts/ToastContext';
import { usePwaT } from '@/lib/i18n/pwaFallback';

interface SettingsCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  onPress: () => void;
  badge?: string | null;
  badgeColor?: 'purple' | 'green' | 'blue' | 'cyan' | 'red';
  manageLabel: string;
  disabled?: boolean;
  disabledTooltip?: string;
}

/**
 * Settings Card Component - Compact version
 */
const SettingsCard: React.FC<SettingsCardProps> = ({
  title,
  description,
  icon,
  onPress,
  badge,
  badgeColor = 'purple',
  manageLabel,
  disabled,
  disabledTooltip,
}) => {
  const badgeColorClasses = {
    purple: 'bg-violet-500/10 text-violet-500 border border-violet-500/20',
    green: 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20',
    blue: 'bg-blue-500/10 text-blue-500 border border-blue-500/20',
    cyan: 'bg-cyan-500/10 text-cyan-500 border border-cyan-500/20',
    red: 'bg-red-500/10 text-red-500 border border-red-500/20'
  };

  // When disabled we keep the click handler (so the SmartSettingsCard's
  // toast still fires) but use the native `disabled` attribute as a safety
  // net AND prevent navigation if onClick somehow gets through. Without
  // this, aria-disabled alone is visual-only — the navigation still ran.
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) {
      e.preventDefault();
      e.stopPropagation();
    }
    onPress();
  };

  return (
    <button
      onClick={handleClick}
      aria-disabled={disabled}
      title={disabled ? disabledTooltip : undefined}
      className={cn(
        'group bg-panel p-5 rounded-2xl border-2 border-border hover:border-violet-500/30 transition-all duration-500 hover:shadow-xl text-left h-full flex flex-col',
        disabled && 'opacity-50 cursor-not-allowed hover:border-border hover:shadow-none',
      )}
    >
      <div className="flex items-start justify-between mb-4">
        <div className="p-2.5 rounded-xl bg-highlight border border-border text-text-secondary group-hover:text-violet-500 group-hover:border-violet-500/30 transition-all duration-500">
          {icon}
        </div>
        {badge && (
          <span className={cn(
            "text-[10px] font-bold tracking-widest px-2 py-0.5 rounded-full uppercase",
            badgeColorClasses[badgeColor]
          )}>
            {badge}
          </span>
        )}
      </div>
      <h3 className="text-lg font-serif font-bold text-text-primary mb-2 transition-colors">
        {title}
      </h3>
      <p className="text-sm text-text-secondary leading-relaxed flex-1 font-light">
        {description}
      </p>
      <div className="mt-5 flex items-center text-text-muted font-bold text-[10px] tracking-widest uppercase group-hover:text-violet-500 transition-all duration-300">
        {manageLabel}
        <ChevronRight className="w-3 h-3 ml-1.5 transform group-hover:translate-x-1 transition-transform" />
      </div>
    </button>
  );
};

/**
 * Settings Hub Screen
 * Main navigation hub for all settings and account management
 */
/**
 * Smart wrapper around SettingsCard that resolves the offline-availability
 * per route via:
 *   - SETTINGS_OFFLINE_SUPPORT table (server-data semantics)
 *   - useIsRouteCached() (live SW cache lookup)
 *
 * Rendered as a per-card sub-component so each card can call useIsRouteCached
 * without rules-of-hooks violations inside the parent's `.map()`.
 */
const SmartSettingsCard: React.FC<{
  card: {
    title: string;
    description: string;
    icon: React.ReactNode;
    route: string;
    badge: string | null;
    badgeColor: 'purple' | 'green' | 'blue' | 'cyan' | 'red';
  };
  isOnline: boolean;
  manageLabel: string;
  routePath: string;
  tooltipNever: string;
  tooltipNotCached: string;
  onPress: () => void;
}> = ({ card, isOnline, manageLabel, routePath, tooltipNever, tooltipNotCached, onPress }) => {
  const support = SETTINGS_OFFLINE_SUPPORT[card.route] ?? 'when-cached';
  // Only probe the cache when offline AND the page is conditionally
  // cacheable. Online + 'never' routes are blocked by the parent click
  // handler anyway.
  const probeUrl = !isOnline && support === 'when-cached' ? routePath : null;
  const { isCached } = useIsRouteCached(probeUrl);

  let disabled = false;
  let disabledTooltip: string | undefined;
  if (!isOnline) {
    if (support === 'never') {
      disabled = true;
      disabledTooltip = tooltipNever;
    } else if (support === 'when-cached' && !isCached) {
      disabled = true;
      disabledTooltip = tooltipNotCached;
    }
  }

  // Guard the click: when disabled, surface a toast instead of letting the
  // parent's handleNavigation run. handleNavigation only blocks the 'never'
  // case — without this wrap, 'when-cached' misses would silently navigate
  // and land on the OfflineFallback page.
  const guardedPress = () => {
    if (disabled && disabledTooltip) {
      showGlobalToast({
        type: 'warning',
        message: disabledTooltip,
        duration: 5000,
      });
      return;
    }
    onPress();
  };

  return (
    <SettingsCard
      title={card.title}
      description={card.description}
      icon={card.icon}
      badge={card.badge}
      badgeColor={card.badgeColor}
      onPress={guardedPress}
      manageLabel={manageLabel}
      disabled={disabled}
      disabledTooltip={disabledTooltip}
    />
  );
};

/**
 * Per-card offline behaviour:
 *   - 'always'      → fully offline-OK (no server data required)
 *   - 'when-cached' → offline-OK iff the page has been visited online once
 *                     (SW navigation cache contains it). Otherwise disabled.
 *   - 'never'       → server interaction inevitable; disabled offline.
 */
type OfflineSupport = 'always' | 'when-cached' | 'never';
const SETTINGS_OFFLINE_SUPPORT: Record<string, OfflineSupport> = {
  AccountSettings: 'when-cached',
  PreferencesSettings: 'always',
  BillingSettings: 'never',
  UsageHistory: 'when-cached',
  CostAnalysis: 'when-cached',
  ImageGallery: 'never',
  PartnerDashboard: 'never',
  ReferralProgram: 'never',
  AdminDashboard: 'never',
  Terms: 'when-cached',
  Privacy: 'when-cached',
  Imprint: 'when-cached',
};

export default function SettingsPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const tPwa = usePwaT();
  const { session, accountStatus } = useAuth();
  const { isAdmin, isPrivileged } = useUserRole();
  const isBetaApproved = isPrivileged || accountStatus === 'approved';
  const [isPartner, setIsPartner] = useState(false);
  const { isOnline } = useOnlineStatus();
  const toast = useToast();

  // Check if user is a partner (admin-only feature during development)
  useEffect(() => {
    const checkPartnerStatus = async () => {
      if (!session?.access_token || !isAdmin) return;

      try {
        const result = await apiClient.get<{ partner: unknown }>('/api/referrals/me');
        setIsPartner(!!result.partner);
      } catch {
        setIsPartner(false);
      }
    };

    checkPartnerStatus();
  }, [session?.access_token, isAdmin]);

  // Route mapping from React Navigation to Next.js
  const routeMap: Record<string, string> = {
    'AccountSettings': '/settings/account',
    'PreferencesSettings': '/settings/preferences',
    'BillingSettings': '/settings/billing',
    'UsageHistory': '/settings/usage',
    'CostAnalysis': '/settings/cost-analysis',
    'ImageGallery': '/settings/images',
    'PartnerDashboard': '/settings/partner',
    'ReferralProgram': '/settings/referrals',
    'AdminDashboard': '/admin',
    'Terms': '/legal/terms',
    'Privacy': '/legal/privacy',
    'Imprint': '/legal/imprint'
  };

  // Admin Cards - only shown if user is admin
  const adminCards = isAdmin ? [
    {
      title: t('settings.admin.title', 'Admin Dashboard'),
      description: t('settings.admin.desc', 'Manage partners, commissions, and payouts'),
      icon: <ShieldCheck className="w-5 h-5" />,
      route: 'AdminDashboard',
      badge: t('settings.badges.admin', 'ADMIN'),
      badgeColor: 'red' as const
    }
  ] : [];

  // Account Settings Cards (Account + Preferences always visible, others only for approved users)
  const accountCards = [
    {
      title: t('settings.account.manage.title', 'Account'),
      description: t('settings.account.manage.desc', 'Manage your profile and security settings'),
      icon: <User className="w-5 h-5" />,
      route: 'AccountSettings',
      badge: null,
      badgeColor: 'purple' as const
    },
    {
      title: t('settings.account.preferences.title', 'Preferences'),
      description: t('settings.account.preferences.desc', 'Customize your app experience'),
      icon: <Settings className="w-5 h-5" />,
      route: 'PreferencesSettings',
      badge: null,
      badgeColor: 'blue' as const
    },
    ...(isBetaApproved ? [
      {
        title: t('settings.media.title', 'Media Gallery'),
        description: t('settings.media.desc', 'Manage your generated images and videos'),
        icon: <Image className="w-5 h-5" />,
        route: 'ImageGallery',
        badge: t('settings.badges.new', 'NEW'),
        badgeColor: 'green' as const
      }
    ] : [])
  ];

  // Billing & Usage Cards
  const billingCards = [
    {
      title: t('settings.billing.credits.title', 'Credits & Billing'),
      description: t('settings.billing.credits.desc', 'Manage your credits and payment methods'),
      icon: <CreditCard className="w-5 h-5" />,
      route: 'BillingSettings',
      badge: null,
      badgeColor: 'cyan' as const
    },
    {
      title: t('settings.billing.usage.title', 'Usage History'),
      description: t('settings.billing.usage.desc', 'View your usage statistics and history'),
      icon: <History className="w-5 h-5" />,
      route: 'UsageHistory',
      badge: t('settings.badges.new', 'NEW'),
      badgeColor: 'green' as const
    },
    {
      title: t('settings.billing.costAnalysis.title', 'Cost Analysis'),
      description: t('settings.billing.costAnalysis.desc', 'Analyze AI costs per book and module'),
      icon: <BarChart2 className="w-5 h-5" />,
      route: 'CostAnalysis',
      badge: t('settings.badges.new', 'NEW'),
      badgeColor: 'green' as const
    },
    ...(isAdmin ? [
      {
        title: t('settings.referrals.title', 'Referral Program'),
        description: t('settings.referrals.desc', 'Share Scribomate and earn credits'),
        icon: <Gift className="w-5 h-5" />,
        route: 'ReferralProgram',
        badge: t('settings.badges.new', 'NEW'),
        badgeColor: 'green' as const
      },
      ...(isPartner ? [{
        title: t('settings.partner.title', 'Partner Dashboard'),
        description: t('settings.partner.desc', 'View your referral earnings and statistics'),
        icon: <Users className="w-5 h-5" />,
        route: 'PartnerDashboard',
        badge: t('settings.badges.partner', 'PARTNER'),
        badgeColor: 'purple' as const
      }] : [])
    ] : [])
  ];

  // Legal Cards
  const legalCards = [
    {
      title: t('settings.legal.terms.title', 'Terms of Service'),
      description: t('settings.legal.terms.desc', 'Read our terms and conditions'),
      icon: <FileText className="w-5 h-5" />,
      route: 'Terms',
      badge: null,
      badgeColor: 'purple' as const
    },
    {
      title: t('settings.legal.privacy.title', 'Privacy Policy'),
      description: t('settings.legal.privacy.desc', 'Learn how we protect your data'),
      icon: <Shield className="w-5 h-5" />,
      route: 'Privacy',
      badge: null,
      badgeColor: 'blue' as const
    },
    {
      title: t('settings.legal.imprint.title', 'Imprint'),
      description: t('settings.legal.imprint.desc', 'Legal information and contact'),
      icon: <Building className="w-5 h-5" />,
      route: 'Imprint',
      badge: null,
      badgeColor: 'red' as const
    }
  ];

  const handleNavigation = (route: string) => {
    if (!isOnline && SETTINGS_OFFLINE_SUPPORT[route] === 'never') {
      toast.warning(tPwa('pwa.offline.toast.navigationBlocked'));
      return;
    }
    const nextRoute = routeMap[route] || '/settings';
    router.push(nextRoute);
  };

  const offlineTooltipNever = tPwa('pwa.offline.disabled.navigation');
  const offlineTooltipNotCached = tPwa('pwa.offline.disabled.bookNotCached');

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
      </div>

      <div className="container mx-auto px-6 py-12 max-w-6xl relative z-10">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('settings.title', 'Settings')}
          </h1>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-cyan-500 rounded-full mb-6" />
          <p className="text-lg text-text-secondary font-light">
            {t('settings.subtitle', 'Manage your account and preferences')}
          </p>
        </div>

        {/* Administration Section - only shown if user is admin */}
        {isAdmin && (
          <div className="mb-12">
            <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
              {t('settings.admin.section', 'Administration')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
              {adminCards.map((card) => (
                <SmartSettingsCard
                  key={card.route}
                  card={card}
                  isOnline={isOnline}
                  manageLabel={t('settings.manage', 'Manage')}
                  routePath={routeMap[card.route] || '/settings'}
                  tooltipNever={offlineTooltipNever}
                  tooltipNotCached={offlineTooltipNotCached}
                  onPress={() => handleNavigation(card.route)}
                />
              ))}
            </div>
            <div className="h-px bg-border/40 w-full mb-12" />
          </div>
        )}

        {/* Account Settings Section */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.account.title', 'Account')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {accountCards.map((card) => (
              <SmartSettingsCard
                key={card.route}
                card={card}
                isOnline={isOnline}
                manageLabel={t('settings.manage', 'Manage')}
                routePath={routeMap[card.route] || '/settings'}
                tooltipNever={offlineTooltipNever}
                tooltipNotCached={offlineTooltipNotCached}
                onPress={() => handleNavigation(card.route)}
              />
            ))}
          </div>
          <div className="h-px bg-border/40 w-full mb-12" />
        </div>

        {/* Billing & Usage Section - only for approved beta users */}
        {isBetaApproved && (
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.billing.title', 'Billing & Usage')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {billingCards.map((card) => (
              <SmartSettingsCard
                key={card.route}
                card={card}
                isOnline={isOnline}
                manageLabel={t('settings.manage', 'Manage')}
                routePath={routeMap[card.route] || '/settings'}
                tooltipNever={offlineTooltipNever}
                tooltipNotCached={offlineTooltipNotCached}
                onPress={() => handleNavigation(card.route)}
              />
            ))}
          </div>
          <div className="h-px bg-border/40 w-full mb-12" />
        </div>
        )}

        {/* App Section — install + offline (PWA) */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.app.title', 'App')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <InstallSettingsButton />
            <SettingsCard
              title={tPwa('pwa.settings.title')}
              description={tPwa('pwa.settings.subtitle')}
              icon={<CloudDownload className="w-5 h-5" />}
              // Bypass routeMap — that map translates legacy React-Native
              // screen names. Our Next-path is already absolute.
              onPress={() => router.push('/settings/offline-books')}
              manageLabel={t('settings.manage', 'Manage')}
            />
          </div>
          <div className="h-px bg-border/40 w-full mb-12" />
        </div>

        {/* Legal Section */}
        <div className="mb-12">
          <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
            {t('settings.legal.title', 'Legal')}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {legalCards.map((card) => (
              <SmartSettingsCard
                key={card.route}
                card={card}
                isOnline={isOnline}
                manageLabel={t('settings.manage', 'Manage')}
                routePath={routeMap[card.route] || '/settings'}
                tooltipNever={offlineTooltipNever}
                tooltipNotCached={offlineTooltipNotCached}
                onPress={() => handleNavigation(card.route)}
              />
            ))}
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}
