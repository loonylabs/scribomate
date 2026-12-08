'use client';

// src/lib/hooks/useQuota.ts
// Quota hook for credit/usage tracking

import { useQuota as useQuotaContext } from '@/lib/contexts/QuotaContext';

export { useQuota } from '@/lib/contexts/QuotaContext';
export default useQuotaContext;
