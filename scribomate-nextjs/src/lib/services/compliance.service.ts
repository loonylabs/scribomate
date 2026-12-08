// src/lib/services/compliance.service.ts
// Legal compliance service for German market requirements
// Handles ToS acceptance recording (§ 305 BGB)

import { apiClient } from './api.client';
import { AsyncStorage } from '@/lib/storage/storage-adapter';
import { logger } from '@/lib/logging';

const TOS_PENDING_KEY = 'pendingTosAcceptance';

export interface TosStatus {
  hasAccepted: boolean;
  currentVersion: string;
  acceptedAt: string | null;
  /** Set once notice has been served: the date the contract ends. */
  terminationEffectiveAt: string | null;
  terminationNotifiedAt: string | null;
}

/**
 * Compliance Service
 * Handles legal compliance requirements for German market
 */
class ComplianceService {
  /**
   * Mark ToS as pending acceptance (called BEFORE OAuth redirect)
   * This is stored locally because OAuth redirect loses state
   */
  async markTosPendingAcceptance(): Promise<void> {
    try {
      const data = {
        pending: true,
        timestamp: new Date().toISOString()
      };
      logger.debug('Marking ToS as pending', { context: 'ComplianceService', metadata: { data } });
      await AsyncStorage.setItem(TOS_PENDING_KEY, JSON.stringify(data));
      logger.debug('ToS pending flag saved to storage', { context: 'ComplianceService' });
    } catch (error) {
      logger.error('Failed to mark ToS pending', { context: 'ComplianceService', error: String(error) });
    }
  }

  /**
   * Check if ToS acceptance is pending (called AFTER OAuth callback)
   */
  async hasPendingTosAcceptance(): Promise<boolean> {
    try {
      const data = await AsyncStorage.getItem(TOS_PENDING_KEY);
      logger.debug('Checking pending ToS', { context: 'ComplianceService', metadata: { rawData: data } });
      if (!data) {
        logger.debug('No pending ToS data found in storage', { context: 'ComplianceService' });
        return false;
      }
      const parsed = JSON.parse(data);
      logger.debug('Parsed pending ToS data', { context: 'ComplianceService', metadata: { parsed } });
      return parsed.pending === true;
    } catch (error) {
      logger.error('Failed to check pending ToS', { context: 'ComplianceService', error: String(error) });
      return false;
    }
  }

  /**
   * Clear pending ToS acceptance flag
   */
  async clearPendingTosAcceptance(): Promise<void> {
    try {
      await AsyncStorage.removeItem(TOS_PENDING_KEY);
    } catch (error) {
      logger.error('Failed to clear pending ToS', { context: 'ComplianceService', error: String(error) });
    }
  }

  /**
   * Record ToS acceptance with backend (§ 305 BGB compliance)
   * Called after successful OAuth login if ToS was accepted
   */
  async recordTosAcceptance(): Promise<{ success: boolean; message?: string }> {
    logger.debug('recordTosAcceptance starting', { context: 'ComplianceService' });
    try {
      logger.debug('Calling API /api/compliance/tos/accept', { context: 'ComplianceService' });
      const response = await apiClient.post('/api/compliance/tos/accept', {}) as {
        success: boolean;
        tosVersion?: string;
        acceptanceId?: string;
        message?: string;
      };
      logger.debug('API response received', { context: 'ComplianceService', metadata: { response } });

      // Clear pending flag on success
      await this.clearPendingTosAcceptance();

      logger.info('ToS acceptance recorded', { context: 'ComplianceService', metadata: { message: response.message } });
      return { success: true, message: response.message };
    } catch (error: any) {
      logger.error('Failed to record ToS acceptance', { context: 'ComplianceService', error: String(error) });
      return { success: false, message: error.message };
    }
  }

  /**
   * Check if user has accepted current ToS version.
   *
   * On failure this reports `hasAccepted: true` deliberately. The consequence
   * of the two errors is not symmetric: wrongly assuming consent shows the
   * dialog one session later, while wrongly assuming refusal locks a paying
   * customer behind an unclosable modal because the network hiccupped.
   */
  async getTosStatus(): Promise<TosStatus> {
    try {
      return (await apiClient.get('/api/compliance/tos/status')) as TosStatus;
    } catch (error) {
      logger.error('Failed to get ToS status', { context: 'ComplianceService', error: String(error) });
      return {
        hasAccepted: true,
        currentVersion: 'unknown',
        acceptedAt: null,
        terminationEffectiveAt: null,
        terminationNotifiedAt: null,
      };
    }
  }

  /**
   * Process pending ToS acceptance after OAuth callback
   * Call this when user state changes to logged in
   */
  async processPendingTosAcceptance(): Promise<void> {
    logger.debug('processPendingTosAcceptance called', { context: 'ComplianceService' });
    const hasPending = await this.hasPendingTosAcceptance();
    logger.debug('hasPendingTosAcceptance result', { context: 'ComplianceService', metadata: { hasPending } });
    if (hasPending) {
      logger.debug('Processing pending ToS acceptance', { context: 'ComplianceService' });
      const result = await this.recordTosAcceptance();
      logger.debug('recordTosAcceptance result', { context: 'ComplianceService', metadata: { result } });
    } else {
      logger.debug('No pending ToS acceptance to process', { context: 'ComplianceService' });
    }
  }
}

export const complianceService = new ComplianceService();
