'use client';

/**
 * User Referral Program Page
 *
 * Allows users to:
 * - Create their own referral code
 * - View their referral code with copy functionality
 * - See referral statistics (total referrals, credits earned)
 * - View rewards history
 *
 * The 15/15 Model:
 * - Buyers get 15% discount on their first purchase
 * - Referrers get 15% of purchased credits as bonus
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Gift,
  Copy,
  Check,
  Loader2,
  Users,
  Sparkles,
  ArrowRight,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared/AdminGuard';
import { OfflineGate } from '@/components/pwa/OfflineFallback';
import { Button } from '@/components/design-system';
import { useAuth } from '@/lib/contexts/AuthContext';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logging';

interface ReferralCode {
  id: string;
  code: string;
  discount_percent: number;
  referrer_credit_percent: number;
  is_active: boolean;
  created_at: string;
}

interface ReferralReward {
  id: string;
  credits_earned: number;
  created_at: string;
}

interface CodeResponse {
  hasCode: boolean;
  code: ReferralCode | null;
}

interface RewardsResponse {
  rewards: ReferralReward[];
  totalCreditsEarned: number;
  totalReferrals: number;
}

interface CreateCodeResponse {
  success: boolean;
  code?: string;
  message?: string;
}

function ReferralProgramContent() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [referralCode, setReferralCode] = useState<ReferralCode | null>(null);
  const [rewards, setRewards] = useState<ReferralReward[]>([]);
  const [stats, setStats] = useState({ totalReferrals: 0, totalCreditsEarned: 0 });
  const [customCode, setCustomCode] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);

  const loadData = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      // Fetch code and rewards in parallel
      const [codeRes, rewardsRes] = await Promise.all([
        apiClient.get<CodeResponse>('/api/referrals/code'),
        apiClient.get<RewardsResponse>('/api/referrals/rewards'),
      ]);

      setReferralCode(codeRes.code);
      setRewards(rewardsRes.rewards || []);
      setStats({
        totalReferrals: rewardsRes.totalReferrals || 0,
        totalCreditsEarned: rewardsRes.totalCreditsEarned || 0,
      });
    } catch (error) {
      logger.error('Failed to load referral data', { context: 'ReferralProgramPage', error: String(error) });
      toast.error(t('settings.referrals.loadError', 'Failed to load referral data'));
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, t, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateCode = async () => {
    try {
      setCreating(true);
      const body = showCustomInput && customCode.trim()
        ? { customCode: customCode.trim().toUpperCase() }
        : {};

      const result = await apiClient.post<CreateCodeResponse>('/api/referrals/code', body);

      if (result.success) {
        toast.success(t('settings.referrals.createSuccess', 'Referral code created!'));
        loadData();
        setCustomCode('');
        setShowCustomInput(false);
      } else {
        toast.error(result.message || t('settings.referrals.createError', 'Failed to create code'));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      toast.error(message);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyCode = async () => {
    if (!referralCode?.code) return;

    try {
      await navigator.clipboard.writeText(referralCode.code);
      setCopied(true);
      toast.success(t('settings.referrals.copied', 'Code copied to clipboard!'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('settings.referrals.copyError', 'Failed to copy'));
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatCredits = (credits: number) => {
    if (credits >= 1000000) {
      return (credits / 1000000).toFixed(2) + 'M';
    }
    if (credits >= 1000) {
      return (credits / 1000).toFixed(1) + 'K';
    }
    return credits.toString();
  };

  return (
    <ScreenLayout>
      {/* Decorative background glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-violet-500/5 blur-[120px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-500/5 blur-[120px] rounded-full animate-pulse" style={{ animationDelay: '2s' }} />
      </div>

      <div className="max-w-4xl mx-auto px-6 py-12 relative z-10">
        {/* Header */}
        <div className="mb-12">
          <h1 className="text-5xl md:text-6xl font-serif font-bold bg-gradient-to-b from-text-primary to-text-secondary bg-clip-text text-transparent mb-4 tracking-tight">
            {t('settings.referrals.pageTitle', 'Referral Program')}
          </h1>
          <div className="h-[2px] w-20 bg-gradient-to-r from-violet-600 to-emerald-500 rounded-full mb-6" />
          <p className="text-lg text-text-secondary font-light">
            {t('settings.referrals.pageSubtitle', 'Share Scribomate with friends and earn credits')}
          </p>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
          </div>
        ) : (
          <>
            {/* How It Works Section */}
            <div className="mb-12">
              <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
                {t('settings.referrals.howItWorks', 'How It Works')}
              </h2>
              <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-xl">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  {/* Step 1 */}
                  <div className="text-center">
                    <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
                      <Gift className="w-7 h-7 text-violet-500" />
                    </div>
                    <h3 className="font-serif font-bold text-text-primary mb-2">
                      {t('settings.referrals.step1Title', 'Share Your Code')}
                    </h3>
                    <p className="text-sm text-text-secondary font-light">
                      {t('settings.referrals.step1Desc', 'Create your unique referral code and share it with friends')}
                    </p>
                  </div>

                  {/* Arrow */}
                  <div className="hidden md:flex items-center justify-center">
                    <ArrowRight className="w-6 h-6 text-text-muted" />
                  </div>

                  {/* Step 2 */}
                  <div className="text-center">
                    <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                      <Users className="w-7 h-7 text-emerald-500" />
                    </div>
                    <h3 className="font-serif font-bold text-text-primary mb-2">
                      {t('settings.referrals.step2Title', 'They Get 15% Off')}
                    </h3>
                    <p className="text-sm text-text-secondary font-light">
                      {t('settings.referrals.step2Desc', 'Your friends save 15% on their first credit purchase')}
                    </p>
                  </div>

                  {/* Arrow */}
                  <div className="hidden md:flex items-center justify-center">
                    <ArrowRight className="w-6 h-6 text-text-muted" />
                  </div>

                  {/* Step 3 */}
                  <div className="text-center">
                    <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
                      <Sparkles className="w-7 h-7 text-cyan-500" />
                    </div>
                    <h3 className="font-serif font-bold text-text-primary mb-2">
                      {t('settings.referrals.step3Title', 'You Earn 15%')}
                    </h3>
                    <p className="text-sm text-text-secondary font-light">
                      {t('settings.referrals.step3Desc', 'Get 15% of their purchased credits as bonus')}
                    </p>
                  </div>
                </div>

                {/* Info Notice */}
                <div className="mt-8 p-4 rounded-xl bg-blue-500/5 border border-blue-500/20 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-blue-500/80 font-light">
                    {t('settings.referrals.firstPurchaseOnly', 'Referral codes can only be used for the buyer\'s first purchase. You cannot use your own code.')}
                  </p>
                </div>
              </div>
            </div>

            {/* Your Code Section */}
            <div className="mb-12">
              <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
                {t('settings.referrals.yourCode', 'Your Referral Code')}
              </h2>

              {referralCode ? (
                <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-xl">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                      <p className="text-[10px] font-bold tracking-widest uppercase text-text-muted mb-2">
                        {t('settings.referrals.shareThisCode', 'Share This Code')}
                      </p>
                      <div className="flex items-center gap-4">
                        <span className="text-4xl font-mono font-bold text-violet-500 tracking-wider">
                          {referralCode.code}
                        </span>
                        <button
                          onClick={handleCopyCode}
                          className={cn(
                            "p-3 rounded-xl border transition-all",
                            copied
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                              : "bg-highlight border-border hover:border-violet-500/30 text-text-muted hover:text-violet-500"
                          )}
                        >
                          {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                        </button>
                      </div>
                    </div>
                    <div className="flex gap-6">
                      <div className="text-center">
                        <p className="text-3xl font-serif font-bold text-emerald-500">
                          {referralCode.discount_percent}%
                        </p>
                        <p className="text-xs text-text-muted font-light">
                          {t('settings.referrals.discountLabel', 'Buyer Discount')}
                        </p>
                      </div>
                      <div className="text-center">
                        <p className="text-3xl font-serif font-bold text-cyan-500">
                          {referralCode.referrer_credit_percent}%
                        </p>
                        <p className="text-xs text-text-muted font-light">
                          {t('settings.referrals.yourRewardLabel', 'Your Reward')}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-xl">
                  <div className="text-center mb-6">
                    <Gift className="w-12 h-12 mx-auto mb-4 text-text-muted" />
                    <h3 className="text-xl font-serif font-bold text-text-primary mb-2">
                      {t('settings.referrals.noCodeYet', 'No Referral Code Yet')}
                    </h3>
                    <p className="text-text-secondary font-light">
                      {t('settings.referrals.createCodeDesc', 'Create your code to start earning credits from referrals')}
                    </p>
                  </div>

                  {showCustomInput ? (
                    <div className="max-w-md mx-auto space-y-4">
                      <div>
                        <label className="block text-xs font-bold tracking-widest uppercase text-text-muted mb-2">
                          {t('settings.referrals.customCodeLabel', 'Custom Code (Optional)')}
                        </label>
                        <input
                          type="text"
                          value={customCode}
                          onChange={(e) => setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          placeholder="MYCODE123"
                          maxLength={20}
                          className="w-full px-4 py-3 bg-highlight border border-border rounded-xl text-text-primary text-center font-mono text-lg tracking-wider focus:border-violet-500/50 outline-none transition-all"
                        />
                        <p className="mt-1 text-xs text-text-muted">
                          {t('settings.referrals.customCodeHint', '4-20 alphanumeric characters. Leave empty for auto-generated code.')}
                        </p>
                      </div>
                      <div className="flex gap-3">
                        <Button
                          variant="secondary"
                          size="lg"
                          fullWidth
                          onClick={() => {
                            setShowCustomInput(false);
                            setCustomCode('');
                          }}
                        >
                          {t('common.cancel', 'Cancel')}
                        </Button>
                        <Button
                          variant="cta"
                          size="lg"
                          fullWidth
                          onClick={handleCreateCode}
                          isLoading={creating}
                          disabled={creating}
                        >
                          {t('settings.referrals.createButton', 'Create Code')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                      <Button
                        variant="cta"
                        size="lg"
                        onClick={handleCreateCode}
                        isLoading={creating}
                        disabled={creating}
                        className="px-8"
                      >
                        {t('settings.referrals.generateCode', 'Generate Code')}
                      </Button>
                      <Button
                        variant="secondary"
                        size="lg"
                        onClick={() => setShowCustomInput(true)}
                        className="px-8"
                      >
                        {t('settings.referrals.chooseCustom', 'Choose Custom Code')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Statistics Section */}
            <div className="mb-12">
              <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
                {t('settings.referrals.statistics', 'Your Statistics')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-xl">
                  <div className="flex items-center gap-4 mb-4">
                    <div className="p-3 rounded-xl bg-violet-500/10 border border-violet-500/20">
                      <Users className="w-6 h-6 text-violet-500" />
                    </div>
                    <p className="text-xs font-bold tracking-widest uppercase text-text-muted">
                      {t('settings.referrals.totalReferrals', 'Total Referrals')}
                    </p>
                  </div>
                  <p className="text-5xl font-serif font-bold text-text-primary">
                    {stats.totalReferrals}
                  </p>
                </div>

                <div className="bg-panel rounded-3xl p-8 border border-border/40 shadow-xl">
                  <div className="flex items-center gap-4 mb-4">
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <Sparkles className="w-6 h-6 text-emerald-500" />
                    </div>
                    <p className="text-xs font-bold tracking-widest uppercase text-text-muted">
                      {t('settings.referrals.creditsEarned', 'Credits Earned')}
                    </p>
                  </div>
                  <p className="text-5xl font-serif font-bold text-emerald-500">
                    {formatCredits(stats.totalCreditsEarned)}
                  </p>
                </div>
              </div>
            </div>

            {/* Rewards History Section */}
            <div>
              <h2 className="text-xs font-bold tracking-[0.2em] uppercase text-text-muted mb-6">
                {t('settings.referrals.rewardsHistory', 'Rewards History')}
              </h2>

              {rewards.length === 0 ? (
                <div className="bg-panel rounded-3xl p-8 border border-border/40 text-center">
                  <Clock className="w-10 h-10 mx-auto mb-4 text-text-muted" />
                  <p className="text-text-secondary font-light">
                    {t('settings.referrals.noRewardsYet', 'No rewards yet. Share your code to start earning!')}
                  </p>
                </div>
              ) : (
                <div className="bg-panel rounded-3xl border border-border/40 overflow-hidden shadow-xl">
                  <div className="divide-y divide-border/40">
                    {rewards.map((reward) => (
                      <div key={reward.id} className="p-6 flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                            <Sparkles className="w-5 h-5 text-emerald-500" />
                          </div>
                          <div>
                            <p className="font-medium text-text-primary">
                              {t('settings.referrals.referralReward', 'Referral Reward')}
                            </p>
                            <p className="text-sm text-text-muted">
                              {formatDate(reward.created_at)}
                            </p>
                          </div>
                        </div>
                        <p className="text-lg font-bold text-emerald-500">
                          +{formatCredits(reward.credits_earned)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </ScreenLayout>
  );
}

export default function ReferralProgramPage() {
  return (
    <AdminGuard>
      <OfflineGate>
        <ReferralProgramContent />
      </OfflineGate>
    </AdminGuard>
  );
}
