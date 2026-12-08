'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import {
  Loader2,
  Trash2,
  Globe2,
  BookOpen,
  Users,
  Calendar,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useDeletePreview } from '@/lib/contexts/DeletePreviewContext';
import { useToast } from '@/lib/hooks/useToast';
import type { CascadeDeleteOptions } from '@/types/delete-preview.types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/design-system';
import { logger } from '@/lib/logging';

import { apiFetch } from '@/lib/api/apiFetch';
interface WorldSummary {
  id: string;
  name: string;
  description?: string;
  bookCount: number;
  entityCount: number;
}

interface WorldManagementContentProps {
  visible: boolean;
}

export const WorldManagementContent: React.FC<WorldManagementContentProps> = ({
  visible,
}) => {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { isAuthenticated } = useAuth();
  const { showDeletePreview } = useDeletePreview();

  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [editingWorldId, setEditingWorldId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return t('bookManagement.dateUnknown');
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return t('bookManagement.dateInvalid');
      return date.toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return t('bookManagement.dateInvalid');
    }
  };

  const loadWorlds = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoading(true);
      const response = await apiFetch('/api/worlds');
      if (!response.ok) throw new Error('Failed to fetch worlds');
      const data = await response.json();
      setWorlds(data.worlds || []);
    } catch (error) {
      logger.error('Failed to load worlds', { context: 'WorldManagementContent', error: String(error) });
      toast.error(t('worldManagement.loadError'));
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  useEffect(() => {
    if (visible) {
      loadWorlds();
    }
  }, [visible, loadWorlds]);

  const handleDeleteWorld = async (worldId: string, name: string) => {
    showDeletePreview(
      {
        entityType: 'world',
        entityId: worldId,
        entityTitle: name,
      },
      async (confirmed, cascadeOptions) => {
        if (confirmed) {
          try {
            setIsLoading(true);
            const response = await apiFetch(`/api/worlds/${worldId}`, {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: cascadeOptions ? JSON.stringify({ cascadeOptions }) : undefined,
            });
            if (!response.ok) throw new Error('Failed to delete world');
            await loadWorlds();
            toast.success(t('worldManagement.deleteSuccess'));
          } catch (error) {
            logger.error('Failed to delete world', { context: 'WorldManagementContent', error: String(error) });
            toast.error(t('worldManagement.deleteError'));
          } finally {
            setIsLoading(false);
          }
        }
      }
    );
  };

  const handleRenameWorld = async (worldId: string) => {
    if (!editingName.trim()) {
      toast.error(t('worldManagement.renameEmptyError'));
      return;
    }
    try {
      setIsLoading(true);
      const response = await apiFetch(`/api/worlds/${worldId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingName }),
      });
      if (!response.ok) throw new Error('Failed to rename world');
      setEditingWorldId(null);
      setEditingName('');
      await loadWorlds();
      toast.success(t('worldManagement.renameSuccess'));
    } catch (error) {
      logger.error('Failed to rename world', { context: 'WorldManagementContent', error: String(error) });
      toast.error(t('worldManagement.renameError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
      {isLoading && worlds.length === 0 ? (
        <div className="text-center py-8 text-text-muted flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t('worldManagement.loading')}
        </div>
      ) : worlds.length === 0 ? (
        <div className="text-center py-8 text-text-muted">
          {t('worldManagement.noWorlds')}
        </div>
      ) : (
        worlds.map((world) => (
          <div
            key={world.id}
            className="p-4 rounded-xl border-2 border-border transition-all"
          >
            {editingWorldId === world.id ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  className="w-full px-3 py-2 border-2 border-purple-500 rounded-lg bg-surface text-text-primary focus:outline-none"
                  autoFocus
                  disabled={isLoading}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRenameWorld(world.id);
                    if (e.key === 'Escape') {
                      setEditingWorldId(null);
                      setEditingName('');
                    }
                  }}
                />
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => { setEditingWorldId(null); setEditingName(''); }}
                    disabled={isLoading}
                    className="flex-1"
                  >
                    {t('bookManagement.cancel')}
                  </Button>
                  <Button
                    variant="cta"
                    size="md"
                    onClick={() => handleRenameWorld(world.id)}
                    disabled={isLoading || !editingName.trim()}
                    className="flex-1"
                  >
                    {t('bookManagement.save')}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {/* World Name */}
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-lg font-semibold text-text-primary truncate flex-1 mr-2 flex items-center gap-2">
                    <Globe2 className="w-5 h-5 text-emerald-500 shrink-0" />
                    {world.name}
                  </h4>
                </div>

                {/* Stats */}
                <div className="flex items-center gap-4 text-sm text-text-secondary mb-3">
                  <div className="flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-text-muted" />
                    <span>
                      {t('worldManagement.bookCount', { count: world.bookCount })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-text-muted" />
                    <span>
                      {t('worldManagement.entityCount', { count: world.entityCount })}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <Button
                    variant="nav"
                    size="md"
                    onClick={() => router.push(`/world-editor?worldId=${world.id}`)}
                    disabled={isLoading}
                    className="flex-1"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{t('worldManagement.openWorld', 'Open')}</span>
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => {
                      setEditingWorldId(world.id);
                      setEditingName(world.name);
                    }}
                    disabled={isLoading}
                  >
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="danger"
                    size="md"
                    onClick={() => handleDeleteWorld(world.id, world.name)}
                    disabled={isLoading}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </>
            )}
          </div>
        ))
      )}
    </div>
  );
};

export default WorldManagementContent;
