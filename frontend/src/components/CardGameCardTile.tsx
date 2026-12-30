import React from 'react';
import { Spade } from 'lucide-react';
import { CardGameCard } from '../types/card-game';
import { getCardTileTestId, getCardTileTitle } from '../utils/card-game';

interface CardGameCardTileProps {
  card: CardGameCard;
  /** Masque la face de la carte (dos uniquement) — main non visible.
   *  Face cachée, l'identifiant de test et le titre sont génériques :
   *  l'identifiant et le libellé de la carte ne fuient jamais dans
   *  data-testid / title / alt. */
  faceDown?: boolean;
  selected?: boolean;
  onClick?: () => void;
  testId?: string;
}

/**
 * Tuile d'une carte du « Jeu de cartes » : image si fournie, sinon libellé.
 * Composant propre à ce domaine, indépendant des maps « Cartes ».
 */
export const CardGameCardTile: React.FC<CardGameCardTileProps> = ({
  card,
  faceDown = false,
  selected = false,
  onClick,
  testId,
}) => {
  // Face cachée : identifiants génériques, jamais l'id ni le libellé de la carte
  const effectiveTestId = getCardTileTestId(faceDown, testId);
  const title = getCardTileTitle(card.label, faceDown);

  const content = faceDown ? (
    <div className="w-full h-full flex flex-col items-center justify-center bg-indigo-100 text-indigo-400 gap-1">
      <Spade className="w-6 h-6" />
      <span className="text-[10px] font-semibold">Face cachée</span>
    </div>
  ) : card.imageUrl ? (
    <img
      src={card.imageUrl}
      alt={card.label}
      className="w-full h-full object-cover"
      onError={(e) => {
        (e.target as HTMLElement).style.display = 'none';
      }}
    />
  ) : (
    <div className="w-full h-full flex items-center justify-center bg-white text-slate-800 px-1.5 py-2 text-center">
      <span className="text-[11px] font-bold leading-tight break-words">{card.label}</span>
    </div>
  );

  const className = `relative w-20 h-28 rounded-xl border-2 overflow-hidden shadow-xs shrink-0 ${
    selected ? 'border-indigo-600 ring-2 ring-indigo-200' : 'border-slate-200'
  } ${onClick ? 'cursor-pointer hover:border-indigo-400 transition' : ''}`;

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={effectiveTestId}
        onClick={onClick}
        title={title}
        className={className}
      >
        {content}
      </button>
    );
  }

  return (
    <div data-testid={effectiveTestId} title={title} className={className}>
      {content}
      {!faceDown && card.imageUrl && (
        <div className="absolute bottom-0 inset-x-0 bg-slate-900/70 text-white text-[10px] font-semibold px-1 py-0.5 truncate">
          {card.label}
        </div>
      )}
    </div>
  );
};
