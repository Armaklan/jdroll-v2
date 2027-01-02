import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { cardGamesApi } from '../api/card-games';
import { CardGameCardTile } from './CardGameCardTile';
import { CardGameDeckView, CardGameView } from '../types/card-game';
import { getDeckTypeLabel, getOwnHand, isDiscardEnabled } from '../utils/card-game';
import {
  AlertCircle,
  CheckCircle2,
  Hand,
  Loader2,
  Play,
  Spade,
} from 'lucide-react';

interface CardGamePostActionsProps {
  campaignId: number;
  topicId: number;
  deck: CardGameDeckView;
  onGameChange: (game: CardGameView) => void;
  onPostCreated: (postId: number) => void;
}

/** Actions du deck sélectionné dans un topic, rendus par le parent à onglets. */
export const CardGamePostActions: React.FC<CardGamePostActionsProps> = ({
  campaignId,
  topicId,
  deck: selectedDeck,
  onGameChange,
  onPostCreated,
}) => {
  const { user } = useAuth();
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user) {
    return null;
  }

  const ownHand = getOwnHand(selectedDeck, user.id);
  const ownHandActive = Boolean(ownHand && ownHand.handEnabled && selectedDeck.ownHandEnabled);
  const ownCards = ownHandActive && ownHand ? ownHand.cards : [];
  const selectedCard = ownCards.find((card) => card.id === selectedCardId) ?? null;
  const discardEnabled = isDiscardEnabled(selectedDeck.settings);

  const handleResult = (res: Awaited<ReturnType<typeof cardGamesApi.draw>>, fallbackSuccess: string) => {
    onGameChange(res.game);
    if (res.post) {
      onPostCreated(res.post.id);
    } else {
      setSuccess(fallbackSuccess);
      setTimeout(() => setSuccess(null), 5000);
    }
  };

  const handleDraw = async () => {
    setIsActing(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await cardGamesApi.draw(campaignId, { deckId: selectedDeck.id, topicId });
      handleResult(res, 'Carte piochée.');
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la pioche.');
    } finally {
      setIsActing(false);
    }
  };

  const handlePlay = async () => {
    setIsActing(true);
    setError(null);
    setSuccess(null);
    try {
      if (selectedDeck.ownHandEnabled) {
        if (!ownHandActive) {
          setError('Aucune main active : piochez d’abord une carte.');
          return;
        }
        if (!selectedCardId) {
          setError('Sélectionnez une carte de votre main à jouer.');
          return;
        }
        const res = await cardGamesApi.play(campaignId, {
          deckId: selectedDeck.id,
          cardId: selectedCardId,
          topicId,
        });
        setSelectedCardId(null);
        handleResult(res, 'Carte jouée.');
      } else {
        const res = await cardGamesApi.play(campaignId, { deckId: selectedDeck.id, topicId });
        handleResult(res, 'Carte piochée et jouée.');
      }
    } catch (err: any) {
      setError(err?.message || 'Erreur lors du jeu de la carte.');
    } finally {
      setIsActing(false);
    }
  };

  return (
    <div data-testid="card-game-post-actions" className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <Spade className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900">Deck - {selectedDeck.name}</h3>
            <p className="text-xs text-slate-500">
              {getDeckTypeLabel(selectedDeck.deckType)} · Piochez ou jouez une carte dans ce sujet
            </p>
          </div>
        </div>
        <span className="text-[11px] text-slate-400 font-medium">
          Pioche : {selectedDeck.deckCount}{discardEnabled ? ` • Défausse : ${selectedDeck.discardCount}` : ''}
        </span>
      </div>

      {ownCards.length > 0 && (
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Votre main ({ownCards.length} carte{ownCards.length > 1 ? 's' : ''})
          </label>
          <div data-testid="card-game-post-card-selector" className="flex flex-wrap gap-2">
            {ownCards.map((card) => (
              <CardGameCardTile
                key={`${selectedDeck.id}-${card.id}`}
                card={card}
                selected={selectedCardId === card.id}
                onClick={() => setSelectedCardId(selectedCardId === card.id ? null : card.id)}
                testId={`card-game-post-card-${selectedDeck.id}-${card.id}`}
              />
            ))}
          </div>
          {selectedCard && (
            <p className="text-[11px] text-indigo-700 font-semibold">Carte sélectionnée : {selectedCard.label}</p>
          )}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          data-testid="card-game-post-draw"
          onClick={handleDraw}
          disabled={isActing || selectedDeck.deckCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold shadow-xs transition disabled:cursor-not-allowed cursor-pointer"
          title="Piocher une carte (publie une action dans ce sujet)"
        >
          {isActing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hand className="w-3.5 h-3.5" />}
          <span>Piocher</span>
        </button>

        <button
          type="button"
          data-testid="card-game-post-play"
          onClick={handlePlay}
          disabled={isActing || (selectedDeck.ownHandEnabled && ownCards.length === 0)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 disabled:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          title={selectedDeck.ownHandEnabled ? 'Jouer la carte sélectionnée de votre main' : 'Tirer et jouer immédiatement une carte'}
        >
          <Play className="w-3.5 h-3.5 text-indigo-600" />
          <span>Jouer une carte</span>
        </button>
      </div>
    </div>
  );
};
