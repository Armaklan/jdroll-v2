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
import { CardGameSettings } from '../types/card-game';
import {
  CARD_GAME_DECK_CHOICES,
  CARD_GAME_EXPERIMENTAL_WARNING,
  CARD_GAME_MAX_CUSTOM_CARDS,
  CardGameDeckChoice,
  CustomCardRow,
  buildCardGameUpdatePayload,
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

const DEFAULT_SETTINGS: CardGameSettings = {
  playersHandEnabled: false,
  playersHandPublic: false,
  mjHandEnabled: false,
  mjHandPublic: false,
};

// Empêche la touche Entrée de soumettre le formulaire campagne englobant.
const blockEnterSubmit = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter') e.preventDefault();
};

/**
 * Configuration du « Jeu de cartes » d'une campagne (onglet d'administration,
 * édition uniquement, derrière le flag `card-games`, réservé au MJ propriétaire
 * ou profil 2 — voir `canAccessCardGameAdmin`).
 *
 * Composant autonome : il charge et sauvegarde son état via les routes
 * `/api/campaigns/:campaignId/card-game` du contrat, sans passer par la
 * soumission du formulaire campagne englobant (bouton type="button").
 *
 * Anti-réponses obsolètes : chargements et sauvegardes sont protégés par un
 * « request gate » (campaignId + request id) — les réponses/erreurs/finally
 * d'une requête précédente ou d'une autre campagne sont ignorés et l'état est
 * réinitialisé au changement de campagne.
 *
 * Si le GET initial échoue, aucun formulaire de sauvegarde n'est rendu
 * (pas de bouton Sauvegarder actif avec deckChoice='none' qui pourrait
 * supprimer le jeu) : seule l'erreur et un bouton « Réessayer » sont affichés.
 */
export const CampaignCardGameConfig: React.FC<CampaignCardGameConfigProps> = ({
  campaignId,
}) => {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [deckChoice, setDeckChoice] = useState<CardGameDeckChoice>('none');
  const [customCards, setCustomCards] = useState<EditableCustomCardRow[]>([]);
  const [settings, setSettings] = useState<CardGameSettings>({ ...DEFAULT_SETTINGS });

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const gateRef = useRef(createRequestGate(campaignId));

  const resetFormState = useCallback(() => {
    setDeckChoice('none');
    setCustomCards([]);
    setSettings({ ...DEFAULT_SETTINGS });
    setSaveError(null);
    setSaveSuccess(null);
  }, []);

  const load = useCallback(async () => {
    const { state, requestId, campaignChanged } = beginRequest(gateRef.current, campaignId);
    gateRef.current = state;
    const isCurrent = () => isCurrentRequest(gateRef.current, campaignId, requestId);

    // Changement de campagne : réinitialise le formulaire et invalide les requêtes en vol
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
      const res = await cardGamesApi.getCardGame(campaignId);
      if (!isCurrent()) return; // réponse obsolète (requête précédente ou autre campagne)
      if (res.game) {
        setDeckChoice(res.game.deckType);
        setCustomCards(
          res.game.customCards.map((c) => ({
            label: c.label,
            imageUrl: c.imageUrl ?? '',
            isUploading: false,
          }))
        );
        setSettings({ ...res.game.settings });
      } else {
        setDeckChoice('none');
        setCustomCards([]);
        setSettings({ ...DEFAULT_SETTINGS });
      }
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

  const updateCustomCard = (index: number, patch: Partial<EditableCustomCardRow>) => {
    setCustomCards((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  };

  const handleCustomCardFile = async (index: number, file: File | null) => {
    if (!file) return;
    const uploadCampaignId = campaignId;
    updateCustomCard(index, { isUploading: true });
    setSaveError(null);
    try {
      // Upload unitaire via l'upload d'image campagne existant
      const res = await campaignsApi.uploadCampaignImage(uploadCampaignId, file);
      // Campagne changée pendant l'upload : on n'applique pas l'URL au formulaire courant
      if (gateRef.current.campaignId !== uploadCampaignId) return;
      updateCustomCard(index, { imageUrl: res.url, isUploading: false });
    } catch (err: any) {
      if (gateRef.current.campaignId !== uploadCampaignId) return;
      updateCustomCard(index, { isUploading: false });
      setSaveError(err?.message || "Erreur lors du téléversement de l'image.");
    }
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaveSuccess(null);

    if (deckChoice === 'custom') {
      const validationError = validateCustomCards(customCards);
      if (validationError) {
        setSaveError(validationError);
        return;
      }
    }

    const { state, requestId } = beginRequest(gateRef.current, campaignId);
    gateRef.current = state;
    const isCurrent = () => isCurrentRequest(gateRef.current, campaignId, requestId);

    setIsSaving(true);
    try {
      const payload = buildCardGameUpdatePayload({ deckChoice, customCards, settings });
      const res = await cardGamesApi.updateCardGame(campaignId, payload);
      if (!isCurrent()) return; // campagne changée ou requête plus récente : réponse ignorée
      if (res.game) {
        setDeckChoice(res.game.deckType);
        setCustomCards(
          res.game.customCards.map((c) => ({
            label: c.label,
            imageUrl: c.imageUrl ?? '',
            isUploading: false,
          }))
        );
        setSettings({ ...res.game.settings });
      } else {
        setDeckChoice('none');
        setCustomCards([]);
      }
      setSaveSuccess('Configuration du jeu de cartes enregistrée.');
    } catch (err: any) {
      if (!isCurrent()) return;
      setSaveError(err?.message || "Erreur lors de l'enregistrement de la configuration.");
    } finally {
      if (!isCurrent()) return;
      setIsSaving(false);
    }
  };

  /**
   * Ligne du tableau « Mains & visibilité » (Joueurs / MJ) :
   * - colonne « Avec main » : case qui pilote playersHandEnabled / mjHandEnabled ;
   * - colonne « Visibilité » : choix radio Privée/Publique rendu UNIQUEMENT
   *   lorsque « Avec main » est coché (totalement masqué sinon, pas désactivé).
   * Testids conservés : `card-game-<prefix>-hand-enabled` (case Avec main) et
   * `card-game-<prefix>-hand-public` (radio Publique) ; ajoutés :
   * `card-game-<prefix>-visibility` (conteneur) et
   * `card-game-<prefix>-hand-public-private` (radio Privée).
   */
  const renderHandRow = (
    rowLabel: string,
    prefix: 'players' | 'mj',
    enabledKey: 'playersHandEnabled' | 'mjHandEnabled',
    publicKey: 'playersHandPublic' | 'mjHandPublic'
  ) => {
    const handEnabled = settings[enabledKey];
    const handPublic = settings[publicKey];
    return (
      <tr className="border-b border-slate-100 last:border-b-0">
        <td className="py-3 pr-3 font-semibold text-slate-700 whitespace-nowrap">{rowLabel}</td>
        <td className="py-3 px-3">
          <input
            type="checkbox"
            data-testid={`card-game-${prefix}-hand-enabled`}
            checked={handEnabled}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, [enabledKey]: e.target.checked }))
            }
            className="w-4 h-4 accent-indigo-600 cursor-pointer"
            aria-label={`Avec main — ${rowLabel}`}
          />
        </td>
        <td className="py-3 pl-3">
          {handEnabled && (
            <div
              data-testid={`card-game-${prefix}-visibility`}
              className="flex items-center gap-4"
              role="radiogroup"
              aria-label={`Visibilité — ${rowLabel}`}
            >
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="radio"
                  name={`${prefix}-visibility`}
                  data-testid={`card-game-${prefix}-hand-public-private`}
                  checked={!handPublic}
                  onChange={() => setSettings((prev) => ({ ...prev, [publicKey]: false }))}
                  className="w-3.5 h-3.5 accent-indigo-600 cursor-pointer"
                />
                <span>Privée</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="radio"
                  name={`${prefix}-visibility`}
                  data-testid={`card-game-${prefix}-hand-public`}
                  checked={handPublic}
                  onChange={() => setSettings((prev) => ({ ...prev, [publicKey]: true }))}
                  className="w-3.5 h-3.5 accent-indigo-600 cursor-pointer"
                />
                <span>Publique</span>
              </label>
            </div>
          )}
        </td>
      </tr>
    );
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
            Associez un jeu de cartes à cette campagne : pioche, mains des joueurs et cartes jouées dans les topics.
          </p>
        </div>
      </div>

      {/* Avertissement expérimental */}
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

  // Échec du GET initial : PAS de formulaire de sauvegarde (un bouton Sauvegarder
  // actif avec deckChoice='none' pourrait supprimer le jeu existant).
  // On affiche l'erreur et un bouton « Réessayer » uniquement.
  if (loadError) {
    return (
      <div data-testid="card-game-config" className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
        {renderHeader()}
        <div
          data-testid="card-game-config-load-error"
          className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-start gap-3"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-xs sm:text-sm font-semibold">Impossible de charger la configuration du jeu de cartes.</p>
            <p className="text-xs mt-1">{loadError}</p>
            <p className="text-xs mt-1 text-rose-600">
              Par sécurité, la sauvegarde est désactivée tant que le chargement n'a pas réussi.
            </p>
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            data-testid="card-game-retry"
            onClick={load}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-sm transition shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Réessayer</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="card-game-config" className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
        {renderHeader()}

        {/* Choix du deck */}
        <div className="space-y-2">
          <label htmlFor="card-game-deck-type" className="block text-xs font-bold uppercase tracking-wider text-slate-700">
            Jeu de cartes associé
          </label>
          <select
            id="card-game-deck-type"
            data-testid="card-game-deck-type"
            value={deckChoice}
            onChange={(e) => setDeckChoice(e.target.value as CardGameDeckChoice)}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 text-sm font-medium text-slate-900 bg-white outline-hidden transition"
          >
            {CARD_GAME_DECK_CHOICES.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-slate-500">
            Choisir « Aucun jeu de cartes » supprime l'association. Changer de deck réinitialise la pioche, les mains et l'historique.
          </p>
        </div>

        {/* Cartes personnalisées */}
        {deckChoice === 'custom' && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                  Cartes personnalisées
                </label>
                <p className="text-xs text-slate-500 mt-0.5">
                  De 1 à {CARD_GAME_MAX_CUSTOM_CARDS} cartes, chacune avec un libellé et une image (URL HTTP(S), chemin /files/ ou /api/card-images/, ou téléversement).
                </p>
              </div>
              <button
                type="button"
                data-testid="card-game-add-custom-card"
                onClick={() =>
                  setCustomCards((prev) => [...prev, { label: '', imageUrl: '', isUploading: false }])
                }
                disabled={customCards.length >= CARD_GAME_MAX_CUSTOM_CARDS}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter une carte</span>
              </button>
            </div>

            {customCards.length === 0 && (
              <p className="text-xs text-slate-400 italic">
                Aucune carte personnalisée : cliquez sur « Ajouter une carte » pour commencer.
              </p>
            )}

            <div className="space-y-2">
              {customCards.map((row, index) => (
                <div
                  key={index}
                  data-testid={`card-game-custom-row-${index}`}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl"
                >
                  <input
                    type="text"
                    data-testid={`card-game-custom-label-${index}`}
                    value={row.label}
                    onChange={(e) => updateCustomCard(index, { label: e.target.value })}
                    onKeyDown={blockEnterSubmit}
                    placeholder="Libellé (ex: As de cœur)"
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition"
                  />
                  {/* type="text" + inputMode="url" : accepte aussi les chemins relatif /files/ issus des uploads */}
                  <input
                    type="text"
                    inputMode="url"
                    data-testid={`card-game-custom-image-${index}`}
                    value={row.imageUrl}
                    onChange={(e) => updateCustomCard(index, { imageUrl: e.target.value })}
                    onKeyDown={blockEnterSubmit}
                    placeholder="https://exemple.com/carte.png ou /files/..."
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition"
                  />
                  <label
                    className={`inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition ${
                      row.isUploading ? 'opacity-50 cursor-wait' : 'cursor-pointer'
                    }`}
                    title="Téléverser une image pour cette carte"
                  >
                    {row.isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{row.isUploading ? 'Envoi...' : 'Image'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/avif"
                      data-testid={`card-game-custom-file-${index}`}
                      className="hidden"
                      disabled={row.isUploading}
                      onChange={(e) => {
                        const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                        handleCustomCardFile(index, file);
                        e.target.value = '';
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
                    data-testid={`card-game-custom-remove-${index}`}
                    onClick={() => setCustomCards((prev) => prev.filter((_, i) => i !== index))}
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

        {/* Mains et visibilité : tableau Joueurs / MJ */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
              Mains & visibilité
            </label>
            <p className="text-xs text-slate-500 mt-0.5">
              « Avec main » : la pioche alimente la main au lieu d'être jouée immédiatement. Le choix de visibilité n'apparaît que si la main est activée.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-semibold">Profil</th>
                  <th className="py-2 px-3 font-semibold">Avec main</th>
                  <th className="py-2 pl-3 font-semibold">Visibilité</th>
                </tr>
              </thead>
              <tbody>
                {renderHandRow('Joueurs', 'players', 'playersHandEnabled', 'playersHandPublic')}
                {renderHandRow('MJ', 'mj', 'mjHandEnabled', 'mjHandPublic')}
              </tbody>
            </table>
          </div>
        </div>

        {/* Notifications */}
        {saveSuccess && (
          <div
            data-testid="card-game-config-success"
            className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}
        {saveError && (
          <div
            data-testid="card-game-config-error"
            className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {/* Sauvegarde autonome : type="button" car le formulaire campagne englobant existe déjà */}
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            data-testid="card-game-save"
            onClick={handleSave}
            disabled={isSaving || customCards.some((c) => c.isUploading)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold rounded-xl text-sm transition shadow-xs disabled:cursor-not-allowed cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{isSaving ? 'Enregistrement...' : 'Enregistrer le jeu de cartes'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
