import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { cardGamesApi } from '../api/card-games';
import { useCardGame } from '../hooks/useCardGame';
import { CardGameCardTile } from './CardGameCardTile';
import { getOwnHand } from '../utils/card-game';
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
  /** Appelé après une action ayant créé un post : le parent recharge la page 1
   *  et navigue vers le nouveau post (même convention que handleRollDice). */
  onPostCreated: (postId: number) => void;
}

/**
 * Actions « Jeu de cartes » dans un topic (même niveau que le bloc de dés) :
 * piocher / jouer une carte, avec création de post dans le topic.
 * Rend null si aucun jeu n'est configuré pour la campagne.
 * Le parent ne le monte que si le flag `card-games` est actif et canPost.
 */
export const CardGamePostActions: React.FC<CardGamePostActionsProps> = ({
  campaignId,
  topicId,
  onPostCreated,
}) => {
  const { user } = useAuth();
  const { game, setGame, isLoading } = useCardGame(campaignId, true);

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [isActing, setIsActing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Jeu non configuré (ou encore en chargement) : rien à afficher
  if (isLoading || !game || !user) {
    return null;
  }

  const ownHand = getOwnHand(game, user.id);
  // Main courante ACTIVE uniquement : une main désactivée (ou absente) n'affiche
  // ni sélecteur ni message dédié — le backend masque déjà ces mains dans l'API.
  const ownHandActive = Boolean(ownHand && ownHand.handEnabled && game.ownHandEnabled);
  const ownCards = ownHandActive && ownHand ? ownHand.cards : [];
  const selectedCard = ownCards.find((c) => c.id === selectedCardId) ?? null;

  const handleResult = (res: Awaited<ReturnType<typeof cardGamesApi.draw>>, fallbackSuccess: string) => {
    setGame(res.game);
    if (res.post) {
      // Le parent recharge la page 1 et navigue vers le nouveau post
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
      const res = await cardGamesApi.draw(campaignId, { topicId });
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
      if (game.ownHandEnabled) {
        if (!ownHandActive) {
          setError('Aucune main active : piochez d’abord une carte.');
          setIsActing(false);
          return;
        }
        if (!selectedCardId) {
          setError('Sélectionnez une carte de votre main à jouer.');
          setIsActing(false);
          return;
        }
        const res = await cardGamesApi.play(campaignId, { cardId: selectedCardId, topicId });
        setSelectedCardId(null);
        handleResult(res, 'Carte jouée.');
      } else {
        // Main désactivée : tire et joue immédiatement
        const res = await cardGamesApi.play(campaignId, { topicId });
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
            <h3 className="font-bold text-base text-slate-900">Jeu de cartes</h3>
            <p className="text-xs text-slate-500">
              Piochez ou jouez une carte : une action est publiée dans ce sujet
            </p>
          </div>
        </div>
        <span className="text-[11px] text-slate-400 font-medium">
          Pioche : {game.deckCount} • Défausse : {game.discardCount}
        </span>
      </div>

      {/* Sélecteur de carte : uniquement si la main courante est active.
          Une main désactivée (ou absente) n'affiche rien. */}
      {ownHandActive && ownHand && (
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">
            Votre main {ownCards.length > 0 ? `(${ownCards.length} carte${ownCards.length > 1 ? 's' : ''})` : ''}
          </label>
          {ownCards.length > 0 ? (
            <div data-testid="card-game-post-card-selector" className="flex flex-wrap gap-2">
              {ownCards.map((card) => (
                <CardGameCardTile
                  key={card.id}
                  card={card}
                  selected={selectedCardId === card.id}
                  onClick={() => setSelectedCardId(selectedCardId === card.id ? null : card.id)}
                  testId={`card-game-post-card-${card.id}`}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 italic">
              Votre main est vide : piochez d'abord une carte.
            </p>
          )}
          {selectedCard && (
            <p className="text-[11px] text-indigo-700 font-semibold">
              Carte sélectionnée : {selectedCard.label}
            </p>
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
          disabled={isActing || game.deckCount === 0}
          className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold shadow-xs transition disabled:cursor-not-allowed cursor-pointer"
          title={game.deckCount === 0 ? 'La pioche est vide : le MJ doit mélanger la défausse' : 'Piocher une carte (publie une action dans ce sujet)'}
        >
          {isActing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hand className="w-3.5 h-3.5" />}
          <span>Piocher</span>
        </button>

        <button
          type="button"
          data-testid="card-game-post-play"
          onClick={handlePlay}
          disabled={isActing || (game.ownHandEnabled && ownCards.length === 0)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 disabled:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          title={
            game.ownHandEnabled
              ? 'Jouer la carte sélectionnée de votre main (publie une action dans ce sujet)'
              : 'Tirer et jouer immédiatement une carte (publie une action dans ce sujet)'
          }
        >
          <Play className="w-3.5 h-3.5 text-indigo-600" />
          <span>Jouer une carte</span>
        </button>
      </div>
    </div>
  );
};
