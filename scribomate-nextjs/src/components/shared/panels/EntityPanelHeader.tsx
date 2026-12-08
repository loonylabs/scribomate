// src/components/shared/panels/EntityPanelHeader.tsx
'use client';

import React from 'react';
import {
  Check,
  ArrowRightCircle,
  Trash2,
  Pencil,
  ChevronDown,
  Package,
  PackageX,
  BookOpen,
  MapPin,
  Users,
  GitBranch,
  PenTool,
  User,
  FileText
} from 'lucide-react';
import { CompressionToggle } from '@/components/shared/compression/CompressionToggle';
import { RichTooltip } from '@/components/shared/RichTooltip';

// Icon mapping from MaterialCommunityIcons names to lucide-react
const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  'book-open': BookOpen,
  'book-open-variant': BookOpen,
  'map-pin': MapPin,
  'users': Users,
  'git-branch': GitBranch,
  'pen-tool': PenTool,
  'user': User,
  'account': User,
  'file-text': FileText,
  'note-text-outline': FileText,
};

interface EntityPanelHeaderProps {
  title: string;
  iconName: string;
  isCurrentStep: boolean;
  hasData: boolean;
  useCompactHeader?: boolean;
  isCollapsed: boolean;
  canJumpToStep?: boolean;

  // Actions
  onToggleCollapse: () => void;
  onJumpToStep?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;

  // Compression (optional)
  isCompressed?: boolean;
  showCompressed?: boolean;
  compressionReduction?: number;
  onCompress?: () => void;
  onDeleteCompression?: () => void;
  onToggleCompressionView?: () => void;
}

export function EntityPanelHeader({
  title,
  iconName,
  isCurrentStep,
  hasData,
  useCompactHeader = false,
  isCollapsed,
  canJumpToStep = false,
  onToggleCollapse,
  onJumpToStep,
  onEdit,
  onRemove,
  isCompressed = false,
  showCompressed = false,
  compressionReduction,
  onCompress,
  onDeleteCompression,
  onToggleCompressionView,
}: EntityPanelHeaderProps) {
  // Get the icon component
  const IconComponent = iconMap[iconName] || BookOpen;

  // Action buttons - shown on hover only (group-hover)
  const ActionButtons = () => (
    <div className="flex items-center gap-1">
      {/* Hover-only action buttons */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        {/* Jump-to-step button */}
        {!isCurrentStep && canJumpToStep && onJumpToStep && (
          <RichTooltip content="Jump to this step" size="compact">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onJumpToStep(); }}
              className="w-6 h-6 bg-violet-600 hover:bg-violet-700 rounded-full flex items-center justify-center transition-colors"
            >
              <ArrowRightCircle className="w-3.5 h-3.5 text-white" />
            </button>
          </RichTooltip>
        )}

        {/* Edit button */}
        {onEdit && hasData && (
          <RichTooltip content="Edit this item" size="compact">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onEdit(); }}
              className="w-6 h-6 bg-highlight-hover hover:bg-border rounded flex items-center justify-center transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-white" />
            </button>
          </RichTooltip>
        )}

        {/* Remove button */}
        {onRemove && hasData && (
          <RichTooltip content="Delete this item" size="compact">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRemove(); }}
              className="w-6 h-6 bg-red-500 hover:bg-red-600 rounded flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 text-white" />
            </button>
          </RichTooltip>
        )}

        {/* Compression Toggle - only when compressed */}
        {isCompressed && onToggleCompressionView && (
          <CompressionToggle
            showCompressed={showCompressed}
            reductionPercentage={compressionReduction}
            onToggle={onToggleCompressionView}
          />
        )}

        {/* Delete Compression button */}
        {isCompressed && onDeleteCompression && (
          <RichTooltip content="Delete compression (restore full data)" size="compact">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDeleteCompression(); }}
              className="w-6 h-6 bg-orange-500 hover:bg-orange-600 rounded flex items-center justify-center transition-colors"
            >
              <PackageX className="w-3.5 h-3.5 text-white" />
            </button>
          </RichTooltip>
        )}

        {/* Compress button - only when NOT compressed */}
        {!isCompressed && onCompress && hasData && (
          <RichTooltip content="Compress this item to save tokens in AI calls" size="compact">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onCompress(); }}
              className="w-6 h-6 bg-violet-600 hover:bg-violet-700 rounded flex items-center justify-center transition-colors"
            >
              <Package className="w-3.5 h-3.5 text-white" />
            </button>
          </RichTooltip>
        )}
      </div>

      {/* Always visible: Status indicator + Chevron */}
      <div className="flex items-center gap-1.5">
        {/* Small status dot indicator */}
        {hasData && (
          <RichTooltip content="Completed" size="compact">
            <div
              className="w-2 h-2 rounded-full bg-green-500"
            />
          </RichTooltip>
        )}

        {/* Chevron - always visible */}
        <ChevronDown
          className={`w-5 h-5 text-gray-400 transition-transform duration-300 ease-in-out ${
            isCollapsed ? 'rotate-0' : 'rotate-180'
          }`}
        />
      </div>
    </div>
  );

  const TitleWithIcon = () => (
    <div className="flex items-center gap-2">
      <IconComponent
        className={`w-5 h-5 ${isCurrentStep || hasData ? 'text-violet-500' : 'text-gray-400'}`}
      />
      <span
        className={`text-sm font-semibold ${
          isCurrentStep ? 'text-text-primary' : 'text-text-secondary'
        }`}
      >
        {title}
      </span>
    </div>
  );

  if (useCompactHeader) {
    // Compact header: Title and buttons on same row for reduced height
    return (
      <div className="flex items-center justify-between gap-2">
        <TitleWithIcon />
        <ActionButtons />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between">
      <TitleWithIcon />
      <ActionButtons />
    </div>
  );
}

export default EntityPanelHeader;
