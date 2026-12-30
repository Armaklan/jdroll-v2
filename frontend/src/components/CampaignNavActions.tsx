import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useFeatures } from '../contexts/FeatureContext';
import { useCardGame } from '../hooks/useCardGame';
import { campaignsApi } from '../api/campaigns';
import { CampaignSummary } from '../types/campaign';
import { CARD_GAME_FEATURE_FLAG, shouldShowCardGameLink } from '../utils/card-game';
import {
  Users,
  MessageCircle,
  Dices,
  SlidersHorizontal,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  StickyNote,
  Map,
  DoorOpen,
  User,
  Spade,
} from 'lucide-react';
import { CharacterDetailModal } from './CharacterDetailModal';

export type CampaignNavTab =
  | 'forum'
  | 'characters'
  | 'topic'
  | 'notes'
  | 'cartes'
  | 'carte'
  | 'card-game'
  | 'none';

export interface CampaignNavActionsProps {
  campaign: CampaignSummary;
  activeTab: CampaignNavTab;
  isAdminMode?: boolean;
  onOpenDiceTower?: () => void;
  hasAlert: boolean;
  isAlertLoading: boolean;
  onToggleAlert: () => void;
  isObserving: boolean;
  isObservingLoading: boolean;
  onToggleObserve: () => void;
}

/**
 * Boutons d'action de navigation d'une campagne (forum, galerie de personnages,
 * note, cartes, tour à dé, à traiter, observer...) partagés entre le header
 * de campagne et le footer de campagne.
 */
export const CampaignNavActions: React.FC<CampaignNavActionsProps> = ({
  campaign,
  activeTab,
  isAdminMode = false,
  onOpenDiceTower,
  hasAlert,
  isAlertLoading,
  onToggleAlert,
  isObserving,
  isObservingLoading,
  onToggleObserve,
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [showLeaveModal, setShowLeaveModal] = useState<boolean>(false);
  const [isLeaving, setIsLeaving] = useState<boolean>(false);
  const [playerCharacterId, setPlayerCharacterId] = useState<number | null>(null);
  const [isCharacterModalOpen, setIsCharacterModalOpen] = useState<boolean>(false);
  const [selectedCharacterId, setSelectedCharacterId] = useState<number | null>(null);

  // Récupérer l'ID du personnage du joueur (uniquement s'il n'en a qu'un seul)
  useEffect(() => {
    if (!user || campaign.userRole !== 'player' || !campaign.id) {
      setPlayerCharacterId(null);
      return;
    }

    const fetchPlayerCharacter = async () => {
      try {
        const data = await campaignsApi.getCampaignCharacters(campaign.id);
        const playerChars = data.categories
          .flatMap(cat => cat.characters)
          .filter(char => char.userId === user.id);

        // Si le joueur a exactement un seul personnage, utiliser son ID
        if (playerChars.length === 1) {
          setPlayerCharacterId(playerChars[0].id);
        } else {
          setPlayerCharacterId(null);
        }
      } catch (err) {
        console.error('Erreur lors de la récupération du personnage du joueur:', err);
        setPlayerCharacterId(null);
      }
    };
    fetchPlayerCharacter();
  }, [user?.id, campaign.id, campaign.userRole]);

  const isMj = Boolean(
    user && (user.id === campaign.mjId || campaign.userRole === 'mj')
  );
  const isCampaignOwner = Boolean(user && user.id === campaign.mjId);
  const isSiteAdmin = Boolean(user && user.profil === 2);
  const isPlayer = Boolean(campaign.userRole === 'player');
  const isCampaignMember = Boolean(user && (isMj || isPlayer));

  // Lien « Jeu de cartes » : flag actif + membre + jeu configuré (jamais pendant les chargements)
  const { isFeatureEnabled, isLoading: isFeaturesLoading } = useFeatures();
  const isCardGamesEnabled = isFeatureEnabled(CARD_GAME_FEATURE_FLAG);
  const { game: cardGame, isLoading: isCardGameLoading } = useCardGame(
    campaign.id,
    isCardGamesEnabled && !isFeaturesLoading && isCampaignMember
  );
  const showCardGameLink = shouldShowCardGameLink({
    isFeatureEnabled: isCardGamesEnabled,
    isFeaturesLoading,
    isCampaignMember,
    isGameLoading: isCardGameLoading,
    hasGame: Boolean(cardGame),
  });

  // Handle link clicks with support for Ctrl+Click, middle click, and right-click "Open in new tab"
  const handleLinkClick = (e: React.MouseEvent, url: string) => {
    // Allow default behavior for Ctrl+Click, Shift+Click, middle click (button 1), or right-click (button 2)
    if (e.ctrlKey || e.shiftKey || e.metaKey || e.button === 1 || e.button === 2) {
      return;
    }
    e.preventDefault();
    navigate(url);
  };

  const handleLeaveCampaign = async () => {
    if (!user) {
      navigate('/login', { state: { from: window.location.pathname } });
      return;
    }
    setIsLeaving(true);
    try {
      await campaignsApi.leaveCampaign(campaign.id);
      // Rediriger vers la page d'accueil ou la liste des campagnes
      navigate('/campaigns');
    } catch (err) {
      console.error('Erreur lors du départ de la campagne :', err);
    } finally {
      setIsLeaving(false);
      setShowLeaveModal(false);
    }
  };

  return (
    <>
      {/* La configuration de la campagne (administration) reste réservée au MJ propriétaire,
          sauf pour un administrateur du site (profil 2) qui peut configurer toutes les campagnes */}
      {(isSiteAdmin || (isAdminMode && isCampaignOwner)) && (
        <a
          href={`/campaigns/${campaign.id}/edit`}
          onClick={(e) => handleLinkClick(e, `/campaigns/${campaign.id}/edit`)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold text-xs border border-amber-200 shadow-2xs transition cursor-pointer"
          title="Modifier la configuration de la campagne"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600" />
          <span>Configurer</span>
        </a>
      )}

      {/* Quitter button (pour les joueurs uniquement) */}
      {isPlayer && !isMj && (
        <>
          <button
            onClick={() => setShowLeaveModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 font-semibold text-xs border border-rose-200 shadow-2xs transition cursor-pointer"
            title="Quitter la campagne"
          >
            <DoorOpen className="w-3.5 h-3.5 text-rose-600" />
            <span>Quitter</span>
          </button>

          {/* Modal de confirmation */}
          {showLeaveModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4 animate-in zoom-in-95 duration-200">
                <h3 className="text-lg font-bold text-slate-900 mb-2">
                  Quitter la campagne
                </h3>
                <p className="text-sm text-slate-600 mb-6">
                  Êtes-vous sûr de vouloir quitter la campagne « <strong className="text-slate-900">{campaign.name}</strong> » ?
                  Vous ne pourrez plus accéder à son contenu.
                </p>
                <div className="flex gap-3 justify-end">
                  <button
                    onClick={() => setShowLeaveModal(false)}
                    disabled={isLeaving}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={handleLeaveCampaign}
                    disabled={isLeaving}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isLeaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Quittance...
                      </>
                    ) : (
                      'Quitter'
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Link 1: Forum de la campagne */}
      {activeTab === 'forum' ? (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs border border-indigo-100">
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Forum de la campagne</span>
        </span>
      ) : (
        <a
          href={`/forum/${campaign.id}`}
          onClick={(e) => handleLinkClick(e, `/forum/${campaign.id}`)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
          title="Accéder au forum de la campagne"
        >
          <MessageCircle className="w-3.5 h-3.5 text-indigo-500" />
          <span>Forum de la campagne</span>
        </a>
      )}

      {/* Link 2: Galerie de personnages */}
      {activeTab === 'characters' ? (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs border border-indigo-100">
          <Users className="w-3.5 h-3.5 text-indigo-600" />
          <span>Galerie de personnages</span>
        </span>
      ) : (
        <a
          href={`/campaigns/${campaign.id}/characters`}
          onClick={(e) => handleLinkClick(e, `/campaigns/${campaign.id}/characters`)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
          title="Accéder à la galerie de personnages de la campagne"
        >
          <Users className="w-3.5 h-3.5 text-indigo-500" />
          <span>Galerie de personnages</span>
        </a>
      )}

      {/* Link 2.5: Mon personnage (joueur avec un seul personnage) */}
      {isPlayer && playerCharacterId && (
        <button
          onClick={() => {
            setSelectedCharacterId(playerCharacterId);
            setIsCharacterModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-purple-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
          title="Accéder à la fiche de votre personnage"
        >
          <User className="w-3.5 h-3.5 text-purple-500" />
          <span>Mon personnage</span>
        </button>
      )}

      {/* Link 3: Note */}
      {isCampaignMember && (
        activeTab === 'notes' ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs border border-indigo-100">
            <StickyNote className="w-3.5 h-3.5 text-indigo-600" />
            <span>Note</span>
          </span>
        ) : (
          <a
            href={`/campaigns/${campaign.id}/notes`}
            onClick={(e) => handleLinkClick(e, `/campaigns/${campaign.id}/notes`)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
            title="Accéder à vos notes personnelles pour cette campagne"
          >
            <StickyNote className="w-3.5 h-3.5 text-indigo-500" />
            <span>Note</span>
          </a>
        )
      )}

      {/* Link: Cartes (accessible pour tout le monde) */}
      {activeTab === 'cartes' || activeTab === 'carte' ? (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs border border-indigo-100">
          <Map className="w-3.5 h-3.5 text-indigo-600" />
          <span>Cartes</span>
        </span>
      ) : (
        <a
          href={`/campaigns/${campaign.id}/cartes`}
          onClick={(e) => handleLinkClick(e, `/campaigns/${campaign.id}/cartes`)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
          title="Accéder aux cartes de la campagne"
        >
          <Map className="w-3.5 h-3.5 text-indigo-500" />
          <span>Cartes</span>
        </a>
      )}

      {/* Link 4: Tour à dé */}
      {isCampaignMember && (
        <button
          onClick={onOpenDiceTower}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
          title="Ouvrir la tour à dés de la campagne"
        >
          <Dices className="w-3.5 h-3.5 text-indigo-500" />
          <span>Tour à dé</span>
        </button>
      )}

      {/* Link 4.5: Jeu de cartes (flag card-games, membre, jeu configuré) */}
      {showCardGameLink && (
        activeTab === 'card-game' ? (
          <span
            data-testid="card-game-nav-link"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold text-xs border border-indigo-100"
          >
            <Spade className="w-3.5 h-3.5 text-indigo-600" />
            <span>Jeu de cartes</span>
          </span>
        ) : (
          <a
            data-testid="card-game-nav-link"
            href={`/campaigns/${campaign.id}/card-game`}
            onClick={(e) => handleLinkClick(e, `/campaigns/${campaign.id}/card-game`)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-700 hover:text-indigo-600 font-semibold text-xs border border-slate-200 shadow-2xs transition cursor-pointer"
            title="Accéder au jeu de cartes de la campagne"
          >
            <Spade className="w-3.5 h-3.5 text-indigo-500" />
            <span>Jeu de cartes</span>
          </a>
        )
      )}

      {/* A traiter / Ne plus être à traiter button */}
      {isCampaignMember && (
        <button
          onClick={onToggleAlert}
          disabled={isAlertLoading}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold text-xs border shadow-2xs transition cursor-pointer ${
            hasAlert
              ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600'
              : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-amber-700 border-slate-200'
          }`}
          title={hasAlert ? "Retirer l'état « À traiter » de cette campagne" : "Marquer cette campagne comme « À traiter »"}
        >
          {isAlertLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <AlertCircle className={`w-3.5 h-3.5 ${hasAlert ? 'text-white' : 'text-amber-600'}`} />
          )}
          <span>{hasAlert ? 'À traiter' : 'Mettre à traiter'}</span>
        </button>
      )}

      {/* Observer / Ne plus observer button */}
      {user && !isMj && !isPlayer && (
        <button
          onClick={onToggleObserve}
          disabled={isObservingLoading}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-semibold text-xs border shadow-2xs transition cursor-pointer ${
            isObserving
              ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-200'
              : 'bg-white hover:bg-slate-50 text-slate-700 hover:text-sky-700 border-slate-200'
          }`}
          title={isObserving ? 'Ne plus observer cette campagne' : 'Observer cette campagne'}
        >
          {isObserving ? (
            <>
              <EyeOff className="w-3.5 h-3.5 text-sky-600" />
              <span>Ne plus observer</span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              <span>Observer</span>
            </>
          )}
        </button>
      )}

      {/* Modale de détail du personnage */}
      <CharacterDetailModal
        isOpen={isCharacterModalOpen}
        onClose={() => setIsCharacterModalOpen(false)}
        characterId={selectedCharacterId}
        campaignId={campaign.id}
        initialCampaign={campaign}
      />
    </>
  );
};
