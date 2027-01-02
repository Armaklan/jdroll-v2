import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useFeatures } from '../contexts/FeatureContext';
import { campaignsApi } from '../api/campaigns';
import { cardGamesApi } from '../api/card-games';
import { useCardGame } from '../hooks/useCardGame';
import { CampaignHeader } from '../components/CampaignHeader';
import { CampaignFooter } from '../components/CampaignFooter';
import { DiceTowerModal } from '../components/DiceTowerModal';
import { CardGameCardTile } from '../components/CardGameCardTile';
import { CampaignSummary } from '../types/campaign';
import { CardGameActionResult, CardGameDeckView, CardGameHand } from '../types/card-game';
import { formatDate } from '../utils/date';
import {
  CARD_GAME_EXPERIMENTAL_WARNING,
  CARD_GAME_FEATURE_FLAG,
  canActOnHand,
  getCardGameDecks,
  getDeckTabLabel,
  getDeckTypeLabel,
  getNonEmptyHands,
  getOwnHand,
  isDiscardEnabled,
  isHandVisibleToViewer,
} from '../utils/card-game';
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  Spade,
  Trash2,
  Shuffle,
  Play,
  Hand,
  History,
} from 'lucide-react';

/** Page « Jeu de cartes » : une section indépendante par deck visible. */
export const CampaignCardGamePage: React.FC = () => {
  const params = useParams<{ campaignId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const campaignId = params.campaignId ? Number(params.campaignId) : 0;
  const { isFeatureEnabled, isLoading: isFeaturesLoading } = useFeatures();
  const isCardGamesEnabled = isFeatureEnabled(CARD_GAME_FEATURE_FLAG);

  const [campaign, setCampaign] = useState<CampaignSummary | null>(null);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [isDiceTowerOpen, setIsDiceTowerOpen] = useState<boolean>(false);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [activeDeckId, setActiveDeckId] = useState<number | null>(null);

  const isMj = Boolean(user && campaign && (user.id === campaign.mjId || campaign.userRole === 'mj'));
  const isMember = Boolean(user && campaign && (isMj || campaign.userRole === 'player'));
  const { game, setGame, isLoading: isGameLoading, error: gameError } = useCardGame(
    campaignId,
    isCardGamesEnabled && !isFeaturesLoading && isMember
  );

  useEffect(() => {
    if (!campaignId) return;
    campaignsApi
      .getCampaign(campaignId)
      .then(setCampaign)
      .catch((err) => setCampaignError(err?.message || 'Erreur lors du chargement de la campagne'));
  }, [campaignId]);

  useEffect(() => {
    if (activeDeckId === null || !game) return;
    if (!getCardGameDecks(game).some((deck) => deck.id === activeDeckId)) {
      setActiveDeckId(null);
    }
  }, [game, activeDeckId]);

  const runAction = useCallback(
    async (action: () => Promise<CardGameActionResult>, successMessage: string | null) => {
      setIsActing(true);
      setActionError(null);
      setActionSuccess(null);
      try {
        const response = await action();
        setGame(response.game);
        if (successMessage) {
          setActionSuccess(successMessage);
          setTimeout(() => setActionSuccess(null), 5000);
        }
      } catch (err: any) {
        setActionError(err?.message || 'Erreur lors de l’action sur le jeu de cartes.');
      } finally {
        setIsActing(false);
      }
    },
    [setGame]
  );

  const handleDraw = (deck: CardGameDeckView) =>
    runAction(
      () => cardGamesApi.draw(campaignId, { deckId: deck.id }),
      deck.ownHandEnabled ? 'Carte piochée dans votre main.' : 'Carte piochée et jouée.'
    );

  const handlePlay = (deck: CardGameDeckView, cardId?: string, targetUserId?: number) =>
    runAction(
      () => cardGamesApi.play(campaignId, { deckId: deck.id, cardId, targetUserId }),
      'Carte jouée.'
    );

  const handleDiscard = (deck: CardGameDeckView, cardId: string, targetUserId?: number) =>
    runAction(
      () => cardGamesApi.discard(campaignId, { deckId: deck.id, cardId, targetUserId }),
      isDiscardEnabled(deck.settings) ? 'Carte défaussée.' : 'Carte replacée dans la pioche et pioche mélangée.'
    );

  const handleShuffleDiscard = (deck: CardGameDeckView) =>
    runAction(
      () => cardGamesApi.shuffleDiscard(campaignId, deck.id),
      'Défausse mélangée et replacée dans la pioche.'
    );

  const renderHandCards = (deck: CardGameDeckView, hand: CardGameHand, isOwn: boolean) => {
    if (!user || hand.cards.length === 0) return null;
    const visible = isHandVisibleToViewer(hand, deck.settings, {
      userId: user.id,
      isMj: Boolean(deck.canManage),
    });
    const canAct = deck.canAct !== false && canActOnHand({
      hand,
      isOwn,
      ownHandEnabled: deck.ownHandEnabled,
      canManage: Boolean(deck.canManage),
    });

    return (
      <div className="flex flex-wrap gap-2">
        {hand.cards.map((card) => (
          <div key={`${deck.id}-${card.id}`} className="flex flex-col items-center gap-1">
            <CardGameCardTile
              card={card}
              faceDown={!visible}
              testId={visible ? `card-game-card-${deck.id}-${card.id}` : undefined}
            />
            {visible && canAct && !isActing && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handlePlay(deck, card.id, isOwn ? undefined : hand.userId)}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10px] font-semibold transition cursor-pointer"
                  title="Jouer cette carte"
                >
                  <Play className="w-3 h-3" />
                  <span>Jouer</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDiscard(deck, card.id, isOwn ? undefined : hand.userId)}
                  className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 border border-slate-200 rounded-lg text-[10px] font-semibold transition cursor-pointer"
                  title={isDiscardEnabled(deck.settings) ? 'Défausser cette carte' : 'Replacer cette carte dans la pioche et mélanger'}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Défausser</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  const renderDeck = (deck: CardGameDeckView, index: number) => {
    if (!user) return null;
    const canAct = deck.canAct !== false;
    const discardEnabled = isDiscardEnabled(deck.settings);
    const ownHand = getOwnHand(deck, user.id);
    const showOwnHand = Boolean(
      ownHand && ownHand.cards.length > 0 && ownHand.handEnabled && deck.ownHandEnabled &&
      isHandVisibleToViewer(ownHand, deck.settings, { userId: user.id, isMj: Boolean(deck.canManage) })
    );
    const otherHands = getNonEmptyHands(deck.hands).filter((hand) =>
      hand.userId !== user.id && isHandVisibleToViewer(hand, deck.settings, {
        userId: user.id,
        isMj: Boolean(deck.canManage),
      })
    );

    return (
      <section data-testid={`card-game-deck-${deck.id}`} className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Spade className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-base text-slate-900">
                  {getDeckTabLabel(deck, index)}
                </h2>
                <p className="text-xs text-slate-500">
                  {getDeckTypeLabel(deck.deckType)} · {deck.settings.isPrivate ? 'Deck privé — accès réservé' : 'Deck partagé avec les membres'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="text-center px-4 py-2 bg-indigo-50 border border-indigo-100 rounded-xl">
                <span data-testid={`card-game-deck-count-${deck.id}`} className="block text-lg font-bold text-indigo-700">
                  {deck.deckCount}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-indigo-500 font-semibold">Pioche</span>
              </div>
              {discardEnabled && (
                <div className="text-center px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl">
                  <span data-testid={`card-game-discard-count-${deck.id}`} className="block text-lg font-bold text-slate-700">
                    {deck.discardCount}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Défausse</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              data-testid={`card-game-draw-${deck.id}`}
              onClick={() => handleDraw(deck)}
              disabled={isActing || !canAct || deck.deckCount === 0}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold shadow-xs transition disabled:cursor-not-allowed cursor-pointer"
              title={deck.deckCount === 0 ? 'La pioche est vide' : 'Piocher une carte'}
            >
              {isActing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hand className="w-3.5 h-3.5" />}
              <span>Piocher</span>
            </button>

            {deck.canManage && discardEnabled && (
              <button
                type="button"
                data-testid={`card-game-shuffle-discard-${deck.id}`}
                onClick={() => handleShuffleDiscard(deck)}
                disabled={isActing || !canAct || deck.discardCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 disabled:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                title="Replacer toutes les cartes de la défausse dans la pioche et les mélanger"
              >
                <Shuffle className="w-3.5 h-3.5 text-indigo-600" />
                <span>Mélanger la défausse</span>
              </button>
            )}

            {deck.deckCount === 0 && (
              <p className="text-xs text-amber-700 font-medium">
                {discardEnabled
                  ? 'La pioche est vide : demandez au MJ de mélanger la défausse.'
                  : 'La pioche est vide.'}
              </p>
            )}
            {!canAct && <p className="text-xs text-slate-500">Vous pouvez consulter ce deck sans le manipuler.</p>}
          </div>
        </div>

        {showOwnHand && ownHand && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Hand className="w-4 h-4 text-indigo-600" />
              <h3 className="font-bold text-sm text-slate-900">Votre main</h3>
              <span className="text-xs text-slate-500">({ownHand.cards.length} carte{ownHand.cards.length > 1 ? 's' : ''})</span>
            </div>
            <div data-testid={`card-game-own-hand-${deck.id}`}>
              {renderHandCards(deck, ownHand, true)}
            </div>
          </div>
        )}

        {otherHands.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Layers className="w-4 h-4 text-indigo-600" />
              <h3 className="font-bold text-sm text-slate-900">Mains des autres membres</h3>
            </div>
            <div data-testid={`card-game-hands-${deck.id}`} className="space-y-4">
              {otherHands.map((hand) => (
                <div key={`${deck.id}-${hand.userId}`} className="space-y-2">
                  <div className="flex items-center gap-2">
                    {hand.avatar ? (
                      <img src={hand.avatar} alt={hand.username} className="w-6 h-6 rounded-full object-cover" />
                    ) : (
                      <span className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[10px] font-bold">
                        {hand.username.substring(0, 2).toUpperCase()}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-slate-800">{hand.username}</span>
                    {hand.isMj && <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded">MJ</span>}
                    <span className="text-[10px] text-slate-400">{hand.cards.length} carte{hand.cards.length > 1 ? 's' : ''}</span>
                  </div>
                  {renderHandCards(deck, hand, false)}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <History className="w-4 h-4 text-indigo-600" />
            <h3 className="font-bold text-sm text-slate-900">Dernières cartes jouées</h3>
          </div>
          <div data-testid={`card-game-recent-plays-${deck.id}`}>
            {deck.recentPlays.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Aucune carte jouée pour le moment.</p>
            ) : (
              <ul className="space-y-2">
                {deck.recentPlays.map((play) => (
                  <li key={`${deck.id}-${play.id}`} className="flex items-center gap-3 p-2 bg-slate-50 border border-slate-100 rounded-xl">
                    <CardGameCardTile card={play.card} testId={`card-game-play-${deck.id}-${play.id}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-800 truncate">{play.username} a joué « {play.card.label} »</p>
                      <p className="text-[11px] text-slate-500">{formatDate(play.createdAt)}</p>
                    </div>
                    {play.topicId && play.postId && (
                      <Link
                        to={`/forum/${campaignId}/${play.topicId}/page/1#post${play.postId}`}
                        className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline shrink-0"
                      >
                        Voir le post
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    );
  };

  const renderContent = () => {
    if (isFeaturesLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-3" />
          <p className="text-sm text-slate-500">Chargement...</p>
        </div>
      );
    }

    if (!isCardGamesEnabled) {
      return (
        <div data-testid="card-game-page-error" className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center max-w-xl mx-auto my-12">
          <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-amber-900 mb-1">Fonctionnalité désactivée</h3>
          <p className="text-sm text-amber-700">Le jeu de cartes n'est pas activé sur cette plateforme.</p>
        </div>
      );
    }

    if (campaignError) {
      return (
        <div data-testid="card-game-page-error" className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-xl mx-auto my-12">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-red-900 mb-1">Erreur de chargement</h3>
          <p className="text-sm text-red-700">{campaignError}</p>
        </div>
      );
    }

    if (!isMember) {
      return (
        <div data-testid="card-game-page-error" className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center max-w-xl mx-auto my-12">
          <AlertCircle className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800 mb-1">Accès restreint</h3>
          <p className="text-sm text-slate-600">Vous devez être joueur ou Maître du Jeu sur cette campagne pour accéder au jeu de cartes.</p>
        </div>
      );
    }

    if (isGameLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="w-10 h-10 text-indigo-600 animate-spin mb-3" />
          <p className="text-sm text-slate-500">Chargement du jeu de cartes...</p>
        </div>
      );
    }

    if (gameError) {
      return (
        <div data-testid="card-game-page-error" className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-xl mx-auto my-12">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-red-900 mb-1">Erreur de chargement</h3>
          <p className="text-sm text-red-700">{gameError}</p>
        </div>
      );
    }

    const decks = getCardGameDecks(game);
    if (!game || decks.length === 0) {
      return (
        <div data-testid="card-game-page-empty" className="bg-white border border-slate-200 rounded-2xl p-10 text-center shadow-xs max-w-xl mx-auto my-12">
          <div className="w-14 h-14 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <Spade className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-800">Aucun jeu de cartes configuré</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-6">
            {isMj
              ? "Aucun deck n'est associé à cette campagne. Configurez-en un depuis l'administration de la campagne."
              : "Le meneur de jeu n'a pas encore configuré de deck visible pour cette campagne."}
          </p>
          {isMj && (
            <button
              type="button"
              onClick={() => navigate(`/campaigns/${campaignId}/edit`)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium text-sm shadow-sm transition cursor-pointer"
            >
              <Spade className="w-4 h-4" />
              <span>Configurer le jeu de cartes</span>
            </button>
          )}
        </div>
      );
    }

    const activeDeck = decks.find((deck) => deck.id === activeDeckId) ?? decks[0];

    return (
      <div data-testid="card-game-page" className="space-y-6">
        <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm font-semibold">{CARD_GAME_EXPERIMENTAL_WARNING}</p>
        </div>

        {actionSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}
        {actionError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        <div
          data-testid="card-game-deck-tabs"
          role="tablist"
          aria-label="Decks de la campagne"
          className="flex gap-2 overflow-x-auto pb-2 border-b border-slate-200"
        >
          {decks.map((deck, index) => {
            const isActive = activeDeck.id === deck.id;
            return (
              <button
                key={deck.id}
                type="button"
                role="tab"
                id={`card-game-deck-tab-${deck.id}`}
                data-testid={`card-game-deck-tab-${deck.id}`}
                aria-selected={isActive}
                aria-controls={`card-game-deck-panel-${deck.id}`}
                onClick={() => setActiveDeckId(deck.id)}
                className={`shrink-0 px-4 py-2 rounded-t-xl border text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                }`}
              >
                {getDeckTabLabel(deck, index)}
              </button>
            );
          })}
        </div>

        <div
          key={activeDeck.id}
          id={`card-game-deck-panel-${activeDeck.id}`}
          data-testid={`card-game-deck-panel-${activeDeck.id}`}
          role="tabpanel"
          aria-labelledby={`card-game-deck-tab-${activeDeck.id}`}
        >
          {renderDeck(activeDeck, decks.indexOf(activeDeck))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col min-h-screen">
      {campaign && (
        <CampaignHeader campaign={campaign} activeTab="card-game" onOpenDiceTower={() => setIsDiceTowerOpen(true)} />
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2.5">
            <Spade className="w-6 h-6 text-indigo-600" />
            <span>Jeu de cartes</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">Piochez, jouez et défaussez des cartes dans les decks de la campagne.</p>
        </div>
        {renderContent()}
      </main>

      {campaign && (
        <CampaignFooter campaign={campaign} activeTab="card-game" onOpenDiceTower={() => setIsDiceTowerOpen(true)} />
      )}
      <DiceTowerModal isOpen={isDiceTowerOpen} onClose={() => setIsDiceTowerOpen(false)} campaignId={campaignId} />
    </div>
  );
};
