import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Spade,
  Trash2,
  Upload,
} from 'lucide-react';
import { campaignsApi } from '../api/campaigns';
import { cardGamesApi } from '../api/card-games';
import { CardGameDeckView } from '../types/card-game';
import { CampaignParticipant } from '../types/campaign';
import {
  CARD_GAME_DECK_CHOICES,
  CARD_GAME_EXPERIMENTAL_WARNING,
  CARD_GAME_MAX_CUSTOM_CARDS,
  CardGameDeckChoice,
  CustomCardRow,
  buildCardGameDecksUpdatePayload,
  getCardGameDecks,
  validateCustomCards,
} from '../utils/card-game';
import {
  beginRequest,
  createRequestGate,
  isCurrentRequest,
} from '../utils/request-gate';

interface CampaignCardGameConfigProps {
  campaignId: number;
}

interface EditableCustomCardRow extends CustomCardRow {
  isUploading: boolean;
}

interface EditableDeck {
  key: string;
  id?: number;
  name: string;
  deckChoice: Exclude<CardGameDeckChoice, 'none'>;
  customCards: EditableCustomCardRow[];
  handEnabled: boolean;
  playersHandPublic: boolean;
  mjHandPublic: boolean;
  isPrivate: boolean;
  allowedUserIds: number[];
  discardEnabled: boolean;
}

let nextLocalDeckKey = 1;

function createEditableDeck(index: number): EditableDeck {
  return {
    key: `local-${nextLocalDeckKey++}`,
    name: `Sans nom ${index + 1}`,
    deckChoice: '32',
    customCards: [],
    handEnabled: false,
    playersHandPublic: false,
    mjHandPublic: false,
    isPrivate: false,
    allowedUserIds: [],
    discardEnabled: true,
  };
}

function toEditableDeck(deck: CardGameDeckView): EditableDeck {
  const settings = deck.settings;
  return {
    key: `deck-${deck.id}`,
    id: deck.id,
    name: deck.name || `Sans nom ${deck.id}`,
    deckChoice: deck.deckType,
    customCards: deck.customCards.map((card) => ({
      label: card.label,
      imageUrl: card.imageUrl ?? '',
      isUploading: false,
    })),
    handEnabled: settings.handEnabled ?? (settings.playersHandEnabled || settings.mjHandEnabled),
    playersHandPublic: settings.playersHandPublic,
    mjHandPublic: settings.mjHandPublic,
    isPrivate: settings.isPrivate === true,
    allowedUserIds: [...(settings.allowedUserIds ?? [])],
    discardEnabled: settings.discardEnabled !== false,
  };
}

// Empêche la touche Entrée de soumettre le formulaire campagne englobant.
const blockEnterSubmit = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter') e.preventDefault();
};

/** Configuration autonome des decks d'une campagne, derrière le flag card-games. */
export const CampaignCardGameConfig: React.FC<CampaignCardGameConfigProps> = ({
  campaignId,
}) => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [decks, setDecks] = useState<EditableDeck[]>([]);
  const [participants, setParticipants] = useState<CampaignParticipant[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const gateRef = useRef(createRequestGate(campaignId));

  const resetFormState = useCallback(() => {
    setDecks([]);
    setParticipants([]);
    setSaveError(null);
    setSaveSuccess(null);
  }, []);

  const load = useCallback(async () => {
    const { state, requestId, campaignChanged } = beginRequest(gateRef.current, campaignId);
    gateRef.current = state;
    const isCurrent = () => isCurrentRequest(gateRef.current, campaignId, requestId);

    if (campaignChanged) {
      resetFormState();
      setLoadError(null);
    }
    if (!campaignId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const [gameResponse, participantList] = await Promise.all([
        cardGamesApi.getCardGame(campaignId),
        campaignsApi.getCampaignParticipants(campaignId),
      ]);
      if (!isCurrent()) return;
      setDecks(getCardGameDecks(gameResponse.game).map(toEditableDeck));
      setParticipants(participantList);
    } catch (err: any) {
      if (!isCurrent()) return;
      setLoadError(err?.message || 'Erreur lors du chargement de la configuration du jeu de cartes.');
    } finally {
      if (!isCurrent()) return;
      setIsLoading(false);
    }
  }, [campaignId, resetFormState]);

  useEffect(() => {
    load();
  }, [load]);

  const updateDeck = (key: string, patch: Partial<EditableDeck>) => {
    setDecks((previous) => previous.map((deck) => (deck.key === key ? { ...deck, ...patch } : deck)));
    setSaveSuccess(null);
  };

  const updateCustomCard = (deckKey: string, index: number, patch: Partial<EditableCustomCardRow>) => {
    setDecks((previous) => previous.map((deck) => (
      deck.key === deckKey
        ? {
            ...deck,
            customCards: deck.customCards.map((row, rowIndex) => (
              rowIndex === index ? { ...row, ...patch } : row
            )),
          }
        : deck
    )));
  };

  const handleCustomCardFile = async (deckKey: string, index: number, file: File | null) => {
    if (!file) return;
    const uploadCampaignId = campaignId;
    updateCustomCard(deckKey, index, { isUploading: true });
    setSaveError(null);
    try {
      const response = await campaignsApi.uploadCampaignImage(uploadCampaignId, file);
      if (gateRef.current.campaignId !== uploadCampaignId) return;
      updateCustomCard(deckKey, index, { imageUrl: response.url, isUploading: false });
    } catch (err: any) {
      if (gateRef.current.campaignId !== uploadCampaignId) return;
      updateCustomCard(deckKey, index, { isUploading: false });
      setSaveError(err?.message || "Erreur lors du téléversement de l'image.");
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaveSuccess(null);

    for (let index = 0; index < decks.length; index += 1) {
      const deck = decks[index];
      if (!deck.name.trim()) {
        setSaveError(`Deck ${index + 1} : le nom du deck est requis.`);
        return;
      }
      if (deck.deckChoice === 'custom') {
        const validationError = validateCustomCards(deck.customCards);
        if (validationError) {
          setSaveError(`Deck ${index + 1} : ${validationError}`);
          return;
        }
      }
    }

    const { state, requestId } = beginRequest(gateRef.current, campaignId);
    gateRef.current = state;
    const isCurrent = () => isCurrentRequest(gateRef.current, campaignId, requestId);
    setIsSaving(true);
    try {
      const payload = buildCardGameDecksUpdatePayload(decks.map((deck) => ({
        id: deck.id,
        name: deck.name,
        deckChoice: deck.deckChoice,
        customCards: deck.customCards,
        handEnabled: deck.handEnabled,
        playersHandPublic: deck.playersHandPublic,
        mjHandPublic: deck.mjHandPublic,
        isPrivate: deck.isPrivate,
        allowedUserIds: deck.allowedUserIds,
        discardEnabled: deck.discardEnabled,
      })));
      const response = await cardGamesApi.updateCardGame(campaignId, payload);
      if (!isCurrent()) return;
      setDecks(getCardGameDecks(response.game).map(toEditableDeck));
      setSaveSuccess('Configuration des decks enregistrée.');
    } catch (err: any) {
      if (!isCurrent()) return;
      setSaveError(err?.message || "Erreur lors de l'enregistrement de la configuration.");
    } finally {
      if (!isCurrent()) return;
      setIsSaving(false);
    }
  };

  const renderHeader = () => (
    <>
      <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
          <Spade className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-slate-900">Jeu de cartes</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configurez plusieurs decks indépendants : mains par membre, confidentialité, joueurs autorisés et défausse.
          </p>
        </div>
      </div>
      <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm font-semibold">{CARD_GAME_EXPERIMENTAL_WARNING}</p>
      </div>
    </>
  );

  if (isLoading) {
    return (
      <div data-testid="card-game-config" className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs flex items-center justify-center gap-3 py-16">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
        <span className="text-sm text-slate-500">Chargement de la configuration du jeu de cartes...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div data-testid="card-game-config" className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
        {renderHeader()}
        <div data-testid="card-game-config-load-error" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-xs sm:text-sm font-semibold">Impossible de charger la configuration du jeu de cartes.</p>
            <p className="text-xs mt-1">{loadError}</p>
            <p className="text-xs mt-1 text-rose-600">Par sécurité, la sauvegarde est désactivée tant que le chargement n'a pas réussi.</p>
          </div>
        </div>
        <div className="flex justify-end">
          <button type="button" data-testid="card-game-retry" onClick={load} className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition shadow-xs cursor-pointer">
            <RefreshCw className="w-4 h-4" />
            <span>Réessayer</span>
          </button>
        </div>
      </div>
    );
  }

  const hasUploadingCard = decks.some((deck) => deck.customCards.some((card) => card.isUploading));

  return (
    <div data-testid="card-game-config" className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
        {renderHeader()}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Decks de la campagne</h3>
            <p className="text-xs text-slate-500 mt-0.5">Chaque deck possède sa pioche, ses mains, son historique et ses réglages.</p>
          </div>
          <button
            type="button"
            data-testid="card-game-add-deck"
            onClick={() => {
              setDecks((previous) => [...previous, createEditableDeck(previous.length)]);
              setSaveSuccess(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un deck</span>
          </button>
        </div>

        {decks.length === 0 && (
          <p data-testid="card-game-no-deck" className="text-sm text-slate-400 italic py-6 text-center border border-dashed border-slate-200 rounded-2xl">
            Aucun deck configuré. Cliquez sur « Ajouter un deck » pour commencer. Enregistrer une liste vide supprime tous les decks.
          </p>
        )}

        {decks.map((deck, deckIndex) => (
          <section
            key={deck.key}
            data-testid={`card-game-deck-${deckIndex}`}
            className="space-y-5 p-4 sm:p-5 border border-slate-200 rounded-2xl bg-slate-50/50"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h4 className="text-sm font-bold text-slate-800">Deck {deckIndex + 1}</h4>
              <button
                type="button"
                data-testid={`card-game-remove-deck-${deckIndex}`}
                onClick={() => setDecks((previous) => previous.filter((item) => item.key !== deck.key))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-xs font-semibold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Supprimer</span>
              </button>
            </div>

            <div className="space-y-2">
              <label htmlFor={`card-game-deck-name-${deckIndex}`} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Nom du deck
              </label>
              <input
                id={`card-game-deck-name-${deckIndex}`}
                type="text"
                required
                maxLength={80}
                data-testid={`card-game-deck-name-${deckIndex}`}
                value={deck.name}
                onChange={(event) => updateDeck(deck.key, { name: event.target.value })}
                onKeyDown={blockEnterSubmit}
                placeholder="Ex. Réserve du MJ"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm font-medium text-slate-900 bg-white outline-hidden transition"
              />
              <p className="text-xs text-slate-500">Ce nom apparaît dans les onglets « Deck - Nom » et dans les posts.</p>
            </div>

            <div className="space-y-2">
              <label htmlFor={`card-game-deck-type-${deckIndex}`} className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                Type de deck
              </label>
              <select
                id={`card-game-deck-type-${deckIndex}`}
                data-testid={`card-game-deck-type-${deckIndex}`}
                value={deck.deckChoice}
                onChange={(event) => updateDeck(deck.key, { deckChoice: event.target.value as EditableDeck['deckChoice'] })}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm font-medium text-slate-900 bg-white outline-hidden transition"
              >
                {CARD_GAME_DECK_CHOICES.filter((choice) => choice.value !== 'none').map((choice) => (
                  <option key={choice.value} value={choice.value}>{choice.label}</option>
                ))}
              </select>
              <p className="text-xs text-slate-500">Changer le type ou les cartes custom réinitialise uniquement ce deck.</p>
            </div>

            {deck.deckChoice === 'custom' && (
              <div className="space-y-3 pt-3 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">Cartes personnalisées</label>
                    <p className="text-xs text-slate-500 mt-0.5">De 1 à {CARD_GAME_MAX_CUSTOM_CARDS} cartes avec libellé et image.</p>
                  </div>
                  <button
                    type="button"
                    data-testid={`card-game-add-custom-card-${deckIndex}`}
                    onClick={() => updateDeck(deck.key, {
                      customCards: [...deck.customCards, { label: '', imageUrl: '', isUploading: false }],
                    })}
                    disabled={deck.customCards.length >= CARD_GAME_MAX_CUSTOM_CARDS}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ajouter une carte</span>
                  </button>
                </div>

                {deck.customCards.length === 0 && (
                  <p className="text-xs text-slate-400 italic">Aucune carte personnalisée.</p>
                )}

                <div className="space-y-2">
                  {deck.customCards.map((row, cardIndex) => (
                    <div
                      key={`${deck.key}-card-${cardIndex}`}
                      data-testid={`card-game-custom-row-${deckIndex}-${cardIndex}`}
                      className="flex flex-col lg:flex-row lg:items-center gap-2 p-3 bg-white border border-slate-200 rounded-xl"
                    >
                      <input
                        type="text"
                        data-testid={`card-game-custom-label-${deckIndex}-${cardIndex}`}
                        value={row.label}
                        onChange={(event) => updateCustomCard(deck.key, cardIndex, { label: event.target.value })}
                        onKeyDown={blockEnterSubmit}
                        placeholder="Libellé (ex: As de cœur)"
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition"
                      />
                      <input
                        type="text"
                        inputMode="url"
                        data-testid={`card-game-custom-image-${deckIndex}-${cardIndex}`}
                        value={row.imageUrl}
                        onChange={(event) => updateCustomCard(deck.key, cardIndex, { imageUrl: event.target.value })}
                        onKeyDown={blockEnterSubmit}
                        placeholder="https://exemple.com/carte.png ou /files/..."
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition"
                      />
                      <label className={`inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 ${row.isUploading ? 'opacity-50 cursor-wait' : 'hover:bg-indigo-50 cursor-pointer'}`}>
                        {row.isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                        <span>{row.isUploading ? 'Envoi...' : 'Image'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
                          data-testid={`card-game-custom-file-${deckIndex}-${cardIndex}`}
                          className="hidden"
                          disabled={row.isUploading}
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            handleCustomCardFile(deck.key, cardIndex, file);
                            event.target.value = '';
                          }}
                        />
                      </label>
                      {row.imageUrl && (
                        <span className="w-8 h-8 rounded-lg bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          <img src={row.imageUrl} alt={row.label || 'Carte'} className="w-full h-full object-cover" />
                        </span>
                      )}
                      <button
                        type="button"
                        data-testid={`card-game-custom-remove-${deckIndex}-${cardIndex}`}
                        onClick={() => updateDeck(deck.key, {
                          customCards: deck.customCards.filter((_, index) => index !== cardIndex),
                        })}
                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer shrink-0"
                        title="Supprimer cette carte"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2 pt-3 border-t border-slate-200">
              <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid={`card-game-hand-enabled-${deckIndex}`}
                  checked={deck.handEnabled}
                  onChange={(event) => updateDeck(deck.key, { handEnabled: event.target.checked })}
                  className="w-4 h-4 mt-0.5 accent-indigo-600 cursor-pointer"
                />
                <span>
                  Une main par membre
                  <span className="block text-[11px] font-normal text-slate-500 mt-0.5">La pioche alimente la main individuelle au lieu de jouer immédiatement la carte.</span>
                </span>
              </label>

              <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid={`card-game-discard-enabled-${deckIndex}`}
                  checked={deck.discardEnabled}
                  onChange={(event) => updateDeck(deck.key, { discardEnabled: event.target.checked })}
                  className="w-4 h-4 mt-0.5 accent-indigo-600 cursor-pointer"
                />
                <span>
                  Avec défausse
                  <span className="block text-[11px] font-normal text-slate-500 mt-0.5">
                    {deck.discardEnabled
                      ? 'Les cartes jouées ou défaussées rejoignent la défausse.'
                      : 'Elles retournent dans la pioche, qui est alors mélangée automatiquement.'}
                  </span>
                </span>
              </label>
            </div>

            {deck.handEnabled && (
              <div className="flex flex-wrap gap-4 p-3 bg-white border border-slate-200 rounded-xl">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid={`card-game-players-hand-public-${deckIndex}`}
                    checked={deck.playersHandPublic}
                    onChange={(event) => updateDeck(deck.key, { playersHandPublic: event.target.checked })}
                    className="w-4 h-4 accent-indigo-600 cursor-pointer"
                  />
                  Mains des joueurs publiques
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid={`card-game-mj-hand-public-${deckIndex}`}
                    checked={deck.mjHandPublic}
                    onChange={(event) => updateDeck(deck.key, { mjHandPublic: event.target.checked })}
                    className="w-4 h-4 accent-indigo-600 cursor-pointer"
                  />
                  Main du MJ publique
                </label>
              </div>
            )}

            <div className="space-y-3 p-3 bg-white border border-slate-200 rounded-xl">
              <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid={`card-game-private-${deckIndex}`}
                  checked={deck.isPrivate}
                  onChange={(event) => updateDeck(deck.key, { isPrivate: event.target.checked })}
                  className="w-4 h-4 mt-0.5 accent-indigo-600 cursor-pointer"
                />
                <span>
                  Deck privé
                  <span className="block text-[11px] font-normal text-slate-500 mt-0.5">Visible et manipulable uniquement par le MJ et les joueurs sélectionnés.</span>
                </span>
              </label>

              {deck.isPrivate && (
                <fieldset className="space-y-2 pl-6">
                  <legend className="text-xs font-bold text-slate-700">Joueurs autorisés</legend>
                  <p className="text-[11px] text-slate-500">Le MJ conserve toujours l'accès. Les actions de ce deck ne sont pas publiées dans les topics.</p>
                  {participants.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Aucun joueur dans cette campagne.</p>
                  ) : participants.map((participant) => (
                    <label key={participant.id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid={`card-game-allowed-user-${deckIndex}-${participant.id}`}
                        checked={deck.allowedUserIds.includes(participant.id)}
                        onChange={(event) => updateDeck(deck.key, {
                          allowedUserIds: event.target.checked
                            ? [...new Set([...deck.allowedUserIds, participant.id])]
                            : deck.allowedUserIds.filter((userId) => userId !== participant.id),
                        })}
                        className="w-4 h-4 accent-indigo-600 cursor-pointer"
                      />
                      <span>{participant.username}</span>
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
          </section>
        ))}

        {saveSuccess && (
          <div data-testid="card-game-config-success" className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}
        {saveError && (
          <div data-testid="card-game-config-error" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            data-testid="card-game-save"
            onClick={handleSave}
            disabled={isSaving || hasUploadingCard}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold rounded-xl text-sm transition shadow-xs disabled:cursor-not-allowed cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Enregistrement...' : 'Enregistrer les decks'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
