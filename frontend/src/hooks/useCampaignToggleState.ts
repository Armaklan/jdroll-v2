import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { campaignsApi } from '../api/campaigns';
import { CampaignSummary } from '../types/campaign';

export interface CampaignToggleState {
  isObserving: boolean;
  isObservingLoading: boolean;
  handleToggleObserve: () => Promise<void>;
  hasAlert: boolean;
  isAlertLoading: boolean;
  handleToggleAlert: () => Promise<void>;
}

/**
 * État partagé des interrupteurs « Observer » et « À traiter » d'une campagne.
 * Utilisé par le header (barre d'actions + recherche flottante) et le footer.
 */
export function useCampaignToggleState(
  campaign: CampaignSummary,
  onObserveChange?: (isObserving: boolean) => void,
  onAlertChange?: (hasAlert: boolean) => void
): CampaignToggleState {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [isObserving, setIsObserving] = useState<boolean>(
    Boolean(campaign.isObserving || campaign.userRole === 'observer')
  );
  const [isObservingLoading, setIsObservingLoading] = useState<boolean>(false);
  const [hasAlert, setHasAlert] = useState<boolean>(Boolean(campaign.hasAlert));
  const [isAlertLoading, setIsAlertLoading] = useState<boolean>(false);

  useEffect(() => {
    setIsObserving(Boolean(campaign.isObserving || campaign.userRole === 'observer'));
  }, [campaign.isObserving, campaign.userRole]);

  useEffect(() => {
    setHasAlert(Boolean(campaign.hasAlert));
  }, [campaign.hasAlert]);

  const handleToggleObserve = async () => {
    if (!user) {
      navigate('/login', { state: { from: window.location.pathname } });
      return;
    }
    setIsObservingLoading(true);
    try {
      const res = await campaignsApi.toggleObserveCampaign(campaign.id, isObserving);
      setIsObserving(res.isObserving);
      if (onObserveChange) {
        onObserveChange(res.isObserving);
      }
    } catch (err) {
      console.error("Erreur lors de la modification de l'observation :", err);
    } finally {
      setIsObservingLoading(false);
    }
  };

  const handleToggleAlert = async () => {
    if (!user) {
      navigate('/login', { state: { from: window.location.pathname } });
      return;
    }
    setIsAlertLoading(true);
    try {
      const res = await campaignsApi.toggleCampaignAlert(campaign.id, hasAlert);
      setHasAlert(res.hasAlert);
      if (onAlertChange) {
        onAlertChange(res.hasAlert);
      }
    } catch (err) {
      console.error("Erreur lors de la modification de l'état à traiter :", err);
    } finally {
      setIsAlertLoading(false);
    }
  };

  return {
    isObserving,
    isObservingLoading,
    handleToggleObserve,
    hasAlert,
    isAlertLoading,
    handleToggleAlert,
  };
}
