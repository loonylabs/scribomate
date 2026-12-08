/**
 * Admin Audio Assets Page
 *
 * Manage SFX and music assets for the timeline editor.
 * Features:
 * - List all audio assets with filters (type, category, source)
 * - Generate new assets via AI (TTA middleware / ElevenLabs)
 * - Upload assets manually
 * - Edit metadata (name, category, tags)
 * - Delete assets (bucket file + DB record)
 * - Audio preview playback
 *
 * Follows the admin coupons page pattern.
 */

'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Upload,
  Trash2,
  Edit3,
  Play,
  Pause,
  Search,
  Music,
  Volume2,
  Loader2,
  Sparkles,
  X,
  RefreshCw,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system/Button';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { cn } from '@/lib/utils';

import { apiFetch } from '@/lib/api/apiFetch';
// ── Types ──────────────────────────────────────────────────

interface AudioAssetJob {
  id: string;
  export_type: 'audio-asset-sfx' | 'audio-asset-music';
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ERROR';
  file_url: string | null;
  file_size_bytes: number | null;
  metadata: {
    audioAsset?: {
      displayName: string;
      category: string;
      durationSeconds?: number;
      source: 'generated' | 'uploaded';
      prompt?: string;
      provider?: string;
      model?: string;
      format?: string;
      tags?: string[];
      storagePath: string;
    };
  } | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

type DialogMode = 'generate' | 'upload' | 'edit' | null;

const SFX_CATEGORIES = ['impacts', 'transitions', 'ambient', 'nature', 'ui', 'voice', 'foley', 'sci-fi', 'horror', 'comedy'];
const MUSIC_CATEGORIES = ['cinematic', 'ambient', 'upbeat', 'classical', 'electronic', 'piano', 'orchestral', 'relaxing', 'dramatic', 'adventure'];

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  COMPLETED: { label: 'Completed', className: 'bg-green-500/20 text-green-400 border-green-500/30' },
  PENDING: { label: 'Pending', className: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30' },
  PROCESSING: { label: 'Processing', className: 'bg-blue-500/20 text-blue-400 border-blue-500/30' },
  ERROR: { label: 'Error', className: 'bg-red-500/20 text-red-400 border-red-500/30' },
};

// ── Audio Preview Hook ─────────────────────────────────────

function useAudioPreview() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const play = useCallback((id: string, url: string) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audio.addEventListener('ended', () => setPlayingId(null));
    audio.play();
    audioRef.current = audio;
    setPlayingId(id);
  }, []);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  }, []);

  const toggle = useCallback((id: string, url: string) => {
    if (playingId === id) {
      stop();
    } else {
      play(id, url);
    }
  }, [playingId, play, stop]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  return { playingId, toggle, stop };
}

// ── Main Page Component ────────────────────────────────────

function AudioAssetsContent() {
  const { t } = useTranslation();
  const toast = useToast();
  const { playingId, toggle } = useAudioPreview();

  // State
  const [assets, setAssets] = useState<AudioAssetJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'sfx' | 'music'>('all');
  const [filterSource, setFilterSource] = useState<'all' | 'generated' | 'uploaded'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [editingAsset, setEditingAsset] = useState<AudioAssetJob | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Generate form state
  const [genType, setGenType] = useState<'sfx' | 'music'>('sfx');
  const [genPrompt, setGenPrompt] = useState('');
  const [genName, setGenName] = useState('');
  const [genCategory, setGenCategory] = useState('');
  const [genDuration, setGenDuration] = useState<number>(5);
  const [genLoop, setGenLoop] = useState(false);
  const [genTags, setGenTags] = useState('');

  // Upload form state
  const [uploadType, setUploadType] = useState<'sfx' | 'music'>('sfx');
  const [uploadName, setUploadName] = useState('');
  const [uploadCategory, setUploadCategory] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDuration, setUploadDuration] = useState<number | undefined>();
  const [uploadTags, setUploadTags] = useState('');

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editTags, setEditTags] = useState('');

  // ── Data Fetching ──────────────────────────────────────

  const loadAssets = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await apiClient.get<{ success: boolean; data: AudioAssetJob[] }>(
        '/api/admin/audio-assets'
      );
      setAssets(response.data || []);
    } catch (error) {
      toast.error('Failed to load audio assets');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  // ── Filtering ──────────────────────────────────────────

  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      if (filterType === 'sfx' && asset.export_type !== 'audio-asset-sfx') return false;
      if (filterType === 'music' && asset.export_type !== 'audio-asset-music') return false;

      const meta = asset.metadata?.audioAsset;
      if (filterSource !== 'all' && meta?.source !== filterSource) return false;

      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const nameMatch = meta?.displayName?.toLowerCase().includes(q);
        const catMatch = meta?.category?.toLowerCase().includes(q);
        const promptMatch = meta?.prompt?.toLowerCase().includes(q);
        const tagMatch = meta?.tags?.some((tag) => tag.toLowerCase().includes(q));
        if (!nameMatch && !catMatch && !promptMatch && !tagMatch) return false;
      }

      return true;
    });
  }, [assets, filterType, filterSource, searchQuery]);

  // ── Generate Handler ───────────────────────────────────

  const handleGenerate = async () => {
    if (!genPrompt || !genName || !genCategory) {
      toast.error('Please fill in all required fields');
      return;
    }

    setIsSubmitting(true);
    try {
      const tags = genTags ? genTags.split(',').map((t) => t.trim()).filter(Boolean) : undefined;

      await apiClient.post('/api/admin/audio-assets', {
        type: genType,
        prompt: genPrompt,
        displayName: genName,
        category: genCategory,
        durationSeconds: genDuration,
        loop: genType === 'sfx' ? genLoop : undefined,
        tags,
      });

      toast.success('Audio generation started');
      setDialogMode(null);
      resetGenerateForm();

      // Poll for completion
      setTimeout(() => loadAssets(), 2000);
      setTimeout(() => loadAssets(), 5000);
      setTimeout(() => loadAssets(), 10000);
      setTimeout(() => loadAssets(), 20000);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Generation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Upload Handler ─────────────────────────────────────

  const handleUpload = async () => {
    if (!uploadFile || !uploadName || !uploadCategory) {
      toast.error('Please fill in all required fields');
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('type', uploadType);
      formData.append('displayName', uploadName);
      formData.append('category', uploadCategory);
      if (uploadDuration) formData.append('durationSeconds', String(uploadDuration));
      if (uploadTags) {
        formData.append('tags', JSON.stringify(uploadTags.split(',').map((t) => t.trim()).filter(Boolean)));
      }

      const response = await apiFetch('/api/admin/audio-assets', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Upload failed');
      }

      toast.success('Audio asset uploaded');
      setDialogMode(null);
      resetUploadForm();
      loadAssets();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Edit Handler ───────────────────────────────────────

  const handleEdit = async () => {
    if (!editingAsset) return;

    setIsSubmitting(true);
    try {
      const tags = editTags ? editTags.split(',').map((t) => t.trim()).filter(Boolean) : undefined;

      await apiClient.patch(`/api/admin/audio-assets/${editingAsset.id}`, {
        displayName: editName || undefined,
        category: editCategory || undefined,
        tags,
      });

      toast.success('Asset updated');
      setDialogMode(null);
      setEditingAsset(null);
      loadAssets();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Update failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Delete Handler ─────────────────────────────────────

  const handleDelete = async (asset: AudioAssetJob) => {
    const name = asset.metadata?.audioAsset?.displayName || asset.id;
    if (!confirm(`Delete "${name}"? This will remove the file and cannot be undone.`)) return;

    try {
      await apiClient.delete(`/api/admin/audio-assets/${asset.id}`);
      toast.success('Asset deleted');
      loadAssets();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Delete failed');
    }
  };

  // ── Form Resets ────────────────────────────────────────

  const resetGenerateForm = () => {
    setGenType('sfx');
    setGenPrompt('');
    setGenName('');
    setGenCategory('');
    setGenDuration(5);
    setGenLoop(false);
    setGenTags('');
  };

  const resetUploadForm = () => {
    setUploadType('sfx');
    setUploadName('');
    setUploadCategory('');
    setUploadFile(null);
    setUploadDuration(undefined);
    setUploadTags('');
  };

  const openEditDialog = (asset: AudioAssetJob) => {
    const meta = asset.metadata?.audioAsset;
    setEditingAsset(asset);
    setEditName(meta?.displayName || '');
    setEditCategory(meta?.category || '');
    setEditTags(meta?.tags?.join(', ') || '');
    setDialogMode('edit');
  };

  const categories = genType === 'sfx' ? SFX_CATEGORIES : MUSIC_CATEGORIES;
  const uploadCategories = uploadType === 'sfx' ? SFX_CATEGORIES : MUSIC_CATEGORIES;

  // ── Render ─────────────────────────────────────────────

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-6xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Audio Assets</h1>
            <p className="text-text-secondary text-sm mt-1">
              Manage SFX and music for the timeline editor
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={loadAssets} disabled={isLoading}>
              <RefreshCw className={cn('w-4 h-4 mr-1', isLoading && 'animate-spin')} />
              Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={() => setDialogMode('upload')}>
              <Upload className="w-4 h-4 mr-1" />
              Upload
            </Button>
            <Button variant="cta" size="sm" onClick={() => setDialogMode('generate')}>
              <Sparkles className="w-4 h-4 mr-1" />
              Generate
            </Button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              placeholder="Search by name, category, prompt..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as any)}
            className="px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm"
          >
            <option value="all">All Types</option>
            <option value="sfx">SFX</option>
            <option value="music">Music</option>
          </select>
          <select
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value as any)}
            className="px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm"
          >
            <option value="all">All Sources</option>
            <option value="generated">AI Generated</option>
            <option value="uploaded">Uploaded</option>
          </select>
          <span className="text-text-muted text-sm">
            {filteredAssets.length} asset{filteredAssets.length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Asset List */}
        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <Loader2 className="w-6 h-6 animate-spin text-text-muted" />
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-text-muted">
            <Music className="w-10 h-10 mb-2 opacity-50" />
            <p>No audio assets found</p>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredAssets.map((asset) => {
              const meta = asset.metadata?.audioAsset;
              const isPlaying = playingId === asset.id;
              const statusBadge = STATUS_BADGES[asset.status] || STATUS_BADGES.ERROR;

              return (
                <div
                  key={asset.id}
                  className="flex items-center gap-4 p-3 rounded-lg border border-border bg-surface hover:bg-highlight-hover transition-colors"
                >
                  {/* Play Button */}
                  <button
                    onClick={() => asset.file_url && toggle(asset.id, asset.file_url)}
                    disabled={!asset.file_url}
                    className={cn(
                      'w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition-colors',
                      asset.file_url
                        ? 'bg-violet-600 hover:bg-violet-700 text-white'
                        : 'bg-highlight text-text-muted cursor-not-allowed'
                    )}
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>

                  {/* Icon */}
                  <div className="flex-shrink-0">
                    {asset.export_type === 'audio-asset-sfx'
                      ? <Volume2 className="w-5 h-5 text-text-muted" />
                      : <Music className="w-5 h-5 text-text-muted" />}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-text-primary text-sm truncate">
                        {meta?.displayName || 'Untitled'}
                      </span>
                      <span className={cn('text-xs px-1.5 py-0.5 rounded border', statusBadge.className)}>
                        {statusBadge.label}
                      </span>
                      {meta?.source === 'generated' && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 border border-purple-500/30">
                          AI
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-text-muted mt-0.5">
                      <span>{asset.export_type === 'audio-asset-sfx' ? 'SFX' : 'Music'}</span>
                      <span>{meta?.category}</span>
                      {meta?.durationSeconds && <span>{meta.durationSeconds.toFixed(1)}s</span>}
                      {meta?.format && <span>.{meta.format}</span>}
                      {asset.file_size_bytes && <span>{(asset.file_size_bytes / 1024).toFixed(0)} KB</span>}
                      {meta?.tags && meta.tags.length > 0 && (
                        <span>{meta.tags.join(', ')}</span>
                      )}
                    </div>
                    {meta?.prompt && (
                      <p className="text-xs text-text-muted mt-0.5 truncate italic">
                        &quot;{meta.prompt}&quot;
                      </p>
                    )}
                    {asset.error_message && (
                      <p className="text-xs text-red-400 mt-0.5 truncate">
                        {asset.error_message}
                      </p>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => openEditDialog(asset)}
                      className="p-2 rounded-lg hover:bg-highlight-hover text-text-muted hover:text-text-primary transition-colors"
                      title="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(asset)}
                      className="p-2 rounded-lg hover:bg-red-500/10 text-text-muted hover:text-red-400 transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Generate Dialog ─────────────────────────────── */}
      {dialogMode === 'generate' && (
        <DialogOverlay onClose={() => { setDialogMode(null); resetGenerateForm(); }}>
          <h2 className="text-lg font-semibold text-text-primary mb-4">Generate Audio Asset</h2>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Type</label>
              <select value={genType} onChange={(e) => { setGenType(e.target.value as any); setGenCategory(''); }}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm">
                <option value="sfx">Sound Effect</option>
                <option value="music">Music</option>
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Prompt *</label>
              <textarea value={genPrompt} onChange={(e) => setGenPrompt(e.target.value)}
                placeholder={genType === 'sfx' ? 'A deep rumbling thunder crash with echoes' : 'Smooth jazz piano trio with upright bass'}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm h-24 resize-none" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Display Name *</label>
                <input value={genName} onChange={(e) => setGenName(e.target.value)}
                  placeholder="Dramatic Thunder"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Category *</label>
                <select value={genCategory} onChange={(e) => setGenCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm">
                  <option value="">Select...</option>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">
                  Duration ({genType === 'sfx' ? '0.5-30s' : '3-600s'})
                </label>
                <input type="number" value={genDuration}
                  onChange={(e) => setGenDuration(Number(e.target.value))}
                  min={genType === 'sfx' ? 0.5 : 3} max={genType === 'sfx' ? 30 : 600} step={0.5}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Tags (comma-separated)</label>
                <input value={genTags} onChange={(e) => setGenTags(e.target.value)}
                  placeholder="dark, cinematic, heavy"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
            </div>

            {genType === 'sfx' && (
              <label className="flex items-center gap-2 text-sm text-text-secondary">
                <input type="checkbox" checked={genLoop} onChange={(e) => setGenLoop(e.target.checked)}
                  className="rounded border-border" />
                Seamless loop
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="secondary" size="sm" onClick={() => { setDialogMode(null); resetGenerateForm(); }}>
              Cancel
            </Button>
            <Button variant="cta" size="sm" onClick={handleGenerate} disabled={isSubmitting || !genPrompt || !genName || !genCategory}>
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />}
              Generate
            </Button>
          </div>
        </DialogOverlay>
      )}

      {/* ── Upload Dialog ───────────────────────────────── */}
      {dialogMode === 'upload' && (
        <DialogOverlay onClose={() => { setDialogMode(null); resetUploadForm(); }}>
          <h2 className="text-lg font-semibold text-text-primary mb-4">Upload Audio Asset</h2>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Type</label>
              <select value={uploadType} onChange={(e) => { setUploadType(e.target.value as any); setUploadCategory(''); }}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm">
                <option value="sfx">Sound Effect</option>
                <option value="music">Music</option>
              </select>
            </div>

            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Audio File *</label>
              <input type="file" accept="audio/*"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm file:mr-3 file:rounded-md file:border-0 file:bg-violet-600 file:px-3 file:py-1 file:text-white file:text-sm file:cursor-pointer" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Display Name *</label>
                <input value={uploadName} onChange={(e) => setUploadName(e.target.value)}
                  placeholder="Gentle Rain"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Category *</label>
                <select value={uploadCategory} onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm">
                  <option value="">Select...</option>
                  {uploadCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Duration (seconds)</label>
                <input type="number" value={uploadDuration || ''} onChange={(e) => setUploadDuration(e.target.value ? Number(e.target.value) : undefined)}
                  placeholder="Auto-detect"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
              <div>
                <label className="text-sm font-medium text-text-secondary block mb-1">Tags (comma-separated)</label>
                <input value={uploadTags} onChange={(e) => setUploadTags(e.target.value)}
                  placeholder="rain, nature, calm"
                  className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="secondary" size="sm" onClick={() => { setDialogMode(null); resetUploadForm(); }}>
              Cancel
            </Button>
            <Button variant="cta" size="sm" onClick={handleUpload} disabled={isSubmitting || !uploadFile || !uploadName || !uploadCategory}>
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Upload className="w-4 h-4 mr-1" />}
              Upload
            </Button>
          </div>
        </DialogOverlay>
      )}

      {/* ── Edit Dialog ─────────────────────────────────── */}
      {dialogMode === 'edit' && editingAsset && (
        <DialogOverlay onClose={() => { setDialogMode(null); setEditingAsset(null); }}>
          <h2 className="text-lg font-semibold text-text-primary mb-4">Edit Audio Asset</h2>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Display Name</label>
              <input value={editName} onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
            </div>
            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Category</label>
              <select value={editCategory} onChange={(e) => setEditCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm">
                <option value="">Select...</option>
                {(editingAsset?.export_type === 'audio-asset-sfx' ? SFX_CATEGORIES : MUSIC_CATEGORIES).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium text-text-secondary block mb-1">Tags (comma-separated)</label>
              <input value={editTags} onChange={(e) => setEditTags(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary text-sm" />
            </div>
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="secondary" size="sm" onClick={() => { setDialogMode(null); setEditingAsset(null); }}>
              Cancel
            </Button>
            <Button variant="cta" size="sm" onClick={handleEdit} disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Edit3 className="w-4 h-4 mr-1" />}
              Save
            </Button>
          </div>
        </DialogOverlay>
      )}
    </ScreenLayout>
  );
}

// ── Dialog Overlay ───────────────────────────────────────

function DialogOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[10000] p-4" onClick={onClose}>
      <div className="bg-panel border border-border rounded-lg shadow-2xl w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} className="absolute top-4 right-4 p-1 text-text-muted hover:text-text-primary">
          <X className="w-5 h-5" />
        </button>
        {children}
      </div>
    </div>
  );
}

// ── Export ────────────────────────────────────────────────

export default function AdminAudioAssetsPage() {
  return (
    <AdminGuard>
      <AudioAssetsContent />
    </AdminGuard>
  );
}
