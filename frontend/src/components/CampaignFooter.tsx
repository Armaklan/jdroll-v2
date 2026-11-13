import React from 'react';
import { CampaignSummary } from '../types/campaign';
import { CampaignNavActions, CampaignNavTab } from './CampaignNavActions';
import { useCampaignToggleState } from '../hooks/useCampaignToggleState';

export interface CampaignFooterProps {
  campaign: CampaignSummary;
  activeTab?: CampaignNavTab;
  isAdminMode?: boolean;
  onOpenDiceTower?: () => void;
}

/**
 * Footer de l'espace campagne : reprend en bas de page les mêmes boutons
 * d'action que la barre du header de campagne (forum, galerie de personnages,
 * note, cartes, tour à dé, à traiter, observer...).
 */
export const CampaignFooter: React.FC<CampaignFooterProps> = ({
  campaign,
  activeTab = 'none',
  isAdminMode = false,
  onOpenDiceTower,
}) => {
  const {
    isObserving,
    isObservingLoading,
    handleToggleObserve,
    hasAlert,
    isAlertLoading,
    handleToggleAlert,
  } = useCampaignToggleState(campaign);

  return (
    <div
      data-testid="campaign-footer"
      className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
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
  );
};
