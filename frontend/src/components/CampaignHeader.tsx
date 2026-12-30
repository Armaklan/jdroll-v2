import React, { useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { CampaignSummary } from '../types/campaign';
import { getUserColorClass } from '../utils/user';
import {
  Crown,
  Users,
  Archive,
  CheckCircle2,
  Upload,
  Loader2,
  AlertCircle,
  X,
  Clock,
  PauseCircle,
  Eye,
} from 'lucide-react';
import { CampaignFloatingSearch } from './CampaignFloatingSearch';
import { CharacterDetailModal } from './CharacterDetailModal';
import { CampaignNavActions } from './CampaignNavActions';
import { useCampaignToggleState } from '../hooks/useCampaignToggleState';

export interface CampaignHeaderProps {
  campaign: CampaignSummary;
  activeTab?: 'forum' | 'characters' | 'topic' | 'notes' | 'cartes' | 'carte' | 'card-game' | 'none';
  isAdminMode?: boolean;
  onOpenDiceTower?: () => void;
  onBannerUpload?: (file: File) => Promise<void> | void;
  isUploadingBanner?: boolean;
  bannerUploadError?: string | null;
  onClearBannerUploadError?: () => void;
  onObserveChange?: (isObserving: boolean) => void;
  onAlertChange?: (hasAlert: boolean) => void;
  onOpenCharacter?: (characterId: number) => void;
}

export const CampaignHeader: React.FC<CampaignHeaderProps> = ({
  campaign,
  activeTab = 'none',
  isAdminMode = false,
  onOpenDiceTower,
  onBannerUpload,
  isUploadingBanner = false,
  bannerUploadError = null,
  onClearBannerUploadError,
  onObserveChange,
  onAlertChange,
}) => {
  const { user } = useAuth();
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const [isDraggingBanner, setIsDraggingBanner] = useState<boolean>(false);
  const [isCharacterModalOpen, setIsCharacterModalOpen] = useState<boolean>(false);
  const [selectedCharacterId, setSelectedCharacterId] = useState<number | null>(null);

  const {
    isObserving,
    isObservingLoading,
    handleToggleObserve,
    hasAlert,
    isAlertLoading,
    handleToggleAlert,
  } = useCampaignToggleState(campaign, onObserveChange, onAlertChange);

  const isMj = Boolean(
    user && (user.id === campaign.mjId || campaign.userRole === 'mj')
  );
  const isAssistantMj = Boolean(user && campaign.isAssistantMj);
  const isPlayer = Boolean(campaign.userRole === 'player');

  const handleDragOver = (e: React.DragEvent) => {
    if (!isAdminMode || !onBannerUpload) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingBanner(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!isAdminMode || !onBannerUpload) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingBanner(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    if (!isAdminMode || !onBannerUpload) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingBanner(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      onBannerUpload(files[0]);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs mb-6">
      {/* Hidden File Input for Banner Upload (Admin Mode) */}
      {isAdminMode && onBannerUpload && (
        <input
          type="file"
          ref={bannerInputRef}
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onBannerUpload(file);
            }
          }}
        />
      )}

      {/* Banner Area */}
      <div
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`h-40 sm:h-48 relative overflow-hidden bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 transition-all ${
          isAdminMode && onBannerUpload ? 'cursor-pointer select-none' : ''
        }`}
        onClick={() => {
          if (isAdminMode && onBannerUpload && !isUploadingBanner) {
            bannerInputRef.current?.click();
          }
        }}
        title={
          isAdminMode && onBannerUpload
            ? 'Glissez-déposez ou cliquez pour modifier la bannière'
            : undefined
        }
      >
        {campaign.banniereForum || campaign.banniere ? (
          <img
            src={campaign.banniereForum || campaign.banniere || undefined}
            alt={campaign.name}
            className="w-full h-full object-cover opacity-100"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
        ) : (
          <img
            src="/ban-empty.png"
            alt={campaign.name}
            className="w-full h-full object-cover"
          />
        )}

        {/* Gradient overlay and metadata */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent flex flex-col justify-end p-6 pointer-events-none">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-indigo-600 text-white shadow-xs">
              {campaign.systeme || 'Système libre'}
            </span>
            {campaign.univers && (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-800/80 backdrop-blur-md text-slate-200 border border-slate-700/50">
                {campaign.univers}
              </span>
            )}
            {campaign.statut === 3 ? (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-sky-950/80 backdrop-blur-md text-sky-300 border border-sky-500/40 flex items-center gap-1">
                <Clock className="w-3 h-3" /> En préparation
              </span>
            ) : campaign.statut === 1 ? (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-950/80 backdrop-blur-md text-amber-300 border border-amber-500/40 flex items-center gap-1">
                <PauseCircle className="w-3 h-3" /> En pause
              </span>
            ) : campaign.isArchived || campaign.statut === 2 ? (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-slate-900/80 backdrop-blur-md text-slate-300 border border-slate-600/40 flex items-center gap-1">
                <Archive className="w-3 h-3" /> Archivée
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-950/80 backdrop-blur-md text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Ouverte
              </span>
            )}
            {hasAlert && (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-500 text-white shadow-xs flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> À traiter
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {campaign.name}
          </h1>
        </div>

        {/* Admin Mode Visual Cue */}
        {isAdminMode && onBannerUpload && !isUploadingBanner && (
          <div className="absolute top-4 right-4 z-10 pointer-events-auto">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                bannerInputRef.current?.click();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900/80 hover:bg-slate-900 backdrop-blur-md text-white text-xs font-semibold rounded-xl border border-white/20 shadow-lg hover:shadow-xl transition-all cursor-pointer"
              title="Glisser-déposer une image ou cliquer pour téléverser"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>Changer la bannière</span>
            </button>
          </div>
        )}

        {/* Dragging Active Overlay */}
        {isAdminMode && isDraggingBanner && (
          <div className="absolute inset-0 z-20 bg-indigo-950/90 backdrop-blur-xs border-4 border-dashed border-amber-400 rounded-2xl flex flex-col items-center justify-center text-white animate-in fade-in duration-150 pointer-events-none">
            <div className="p-3 bg-amber-500/20 text-amber-300 rounded-full mb-2 animate-bounce">
              <Upload className="w-10 h-10" />
            </div>
            <p className="text-base font-bold text-amber-300">Déposez l'image ici</p>
            <p className="text-xs text-slate-300 mt-1">pour remplacer la bannière de la campagne</p>
          </div>
        )}

        {/* Uploading In Progress Overlay */}
        {isUploadingBanner && (
          <div className="absolute inset-0 z-20 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center text-white animate-in fade-in duration-150">
            <Loader2 className="w-8 h-8 text-amber-400 animate-spin mb-2" />
            <p className="text-sm font-semibold text-white">Téléversement de la bannière...</p>
          </div>
        )}
      </div>

      {/* Banner Upload Error display */}
      {bannerUploadError && (
        <div className="px-4 py-2.5 bg-rose-50 border-t border-rose-200 text-rose-700 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{bannerUploadError}</span>
          </div>
          {onClearBannerUploadError && (
            <button
              onClick={onClearBannerUploadError}
              className="text-rose-500 hover:text-rose-700 font-bold ml-2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Campaign Meta Bar */}
      <div className="p-4 sm:px-6 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm text-slate-600">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-1.5 font-medium">
            <Crown className="w-4 h-4 text-amber-500" />
            <span>
              MJ : <strong className={getUserColorClass(campaign.mjProfil, 'text-slate-800 font-semibold')}>{campaign.mjUsername}</strong>
            </span>
          </div>

          <div className="flex items-center gap-1.5 font-medium">
            <Users className="w-4 h-4 text-indigo-500" />
            <span>
              Joueurs : <strong className="text-slate-800 font-semibold">{campaign.nbJoueursActuel}</strong>
              {campaign.nbJoueurs > 0 && <span> / {campaign.nbJoueurs}</span>}
            </span>
          </div>

          {isMj && !isAssistantMj && (
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
              <Crown className="w-3 h-3" /> Vous êtes le Maître du Jeu
            </span>
          )}

          {isAssistantMj && (
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center gap-1">
              <Crown className="w-3 h-3" /> Vous êtes MJ Assistant
            </span>
          )}

          {isObserving && !isMj && !isPlayer && (
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-sky-100 text-sky-800 border border-sky-200 flex items-center gap-1">
              <Eye className="w-3 h-3 text-sky-600" /> Observateur
            </span>
          )}
        </div>

        {/* 3 Main Action Links + Admin Config */}
        <div className="flex flex-wrap items-center gap-2">
          <CampaignNavActions
            campaign={campaign}
            activeTab={activeTab}
            isAdminMode={isAdminMode}
            onOpenDiceTower={onOpenDiceTower}
            hasAlert={hasAlert}
            isAlertLoading={isAlertLoading}
            onToggleAlert={handleToggleAlert}
            isObserving={isObserving}
            isObservingLoading={isObservingLoading}
            onToggleObserve={handleToggleObserve}
          />
        </div>
      </div>

      {/* Bouton et modal de recherche flottante pour la campagne */}
      <CampaignFloatingSearch
        campaign={campaign}
        activeTab={activeTab}
        onOpenDiceTower={onOpenDiceTower}
        onToggleAlert={handleToggleAlert}
        hasAlert={hasAlert}
        isAlertLoading={isAlertLoading}
        onOpenCharacter={(charId) => {
          setSelectedCharacterId(charId);
          setIsCharacterModalOpen(true);
        }}
      />

      {/* Modale de détail du personnage */}
      <CharacterDetailModal
        isOpen={isCharacterModalOpen}
        onClose={() => setIsCharacterModalOpen(false)}
        characterId={selectedCharacterId}
        campaignId={campaign.id}
        initialCampaign={campaign}
      />
    </div>
  );
};
