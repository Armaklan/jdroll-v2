import React, { useEffect, useRef, useState } from 'react';
import { campaignsApi } from '../api/campaigns';
import { WysiwygEditor } from './WysiwygEditor';
import { GraphicSheetPages } from './GraphicSheetPages';
import { ProgrammedSheetRenderer } from './ProgrammedSheetRenderer';
import { CharacterWidgetsEditor } from './CharacterWidgetsEditor';
import {
  CampaignCharacter,
  CampaignParticipant,
  CampaignSummary,
} from '../types/campaign';
import { parseSheetDefinition, resolveSheetMode } from '../utils/programmed-sheet';
import {
  CharacterFormData,
  buildCreateCharacterPayload,
  buildUpdateCharacterPayload,
  characterToFormData,
  emptyCharacterFormData,
  validateCharacterForm,
} from '../utils/character-form';
import {
  AlertCircle,
  Check,
  Edit2,
  Eye,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Link as LinkIcon,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Tag,
  Upload,
  User,
  X,
} from 'lucide-react';

interface CharacterFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId: number;
  campaign: CampaignSummary | null;
  /** Catégories sélectionnables (hors catégories virtuelles) */
  categories: { id: number | null; name: string }[];
  participants: CampaignParticipant[];
  isMj: boolean;
  /** Personnage à éditer, ou null en mode création */
  character: CampaignCharacter | null;
  /** Appelé après un enregistrement réussi (avant la fermeture) */
  onSaved: (saved: CampaignCharacter, mode: 'create' | 'edit') => void | Promise<void>;
  /** Notification optionnelle (toast) pour les actions annexes comme l'upload d'avatar */
  onToast?: (text: string, type: 'success' | 'error') => void;
}

/**
 * Modale de création / édition d'un personnage.
 * Extraite de la galerie des personnages pour être réutilisable
 * depuis n'importe quelle page (ex: modale de détail d'un personnage)
 * sans quitter la page courante.
 */
export const CharacterFormModal: React.FC<CharacterFormModalProps> = ({
  isOpen,
  onClose,
  campaignId,
  campaign,
  categories,
  participants,
  isMj,
  character,
  onSaved,
  onToast,
}) => {
  const [formData, setFormData] = useState<CharacterFormData>(() => emptyCharacterFormData(null));
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Avatar upload / url state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarMode, setAvatarMode] = useState<'url' | 'upload'>('url');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState<boolean>(false);
  const [isDraggingPreview, setIsDraggingPreview] = useState<boolean>(false);

  // Référence vers la dernière campagne connue : utilisée à l'initialisation
  // sans réinitialiser le formulaire si la campagne change pendant la saisie.
  const campaignRef = useRef(campaign);
  campaignRef.current = campaign;

  // Initialise le formulaire à chaque ouverture
  useEffect(() => {
    if (!isOpen) return;
    const camp = campaignRef.current;
    if (character) {
      setFormData(characterToFormData(character, camp));
      setAvatarMode(character.avatar && character.avatar.startsWith('/files/') ? 'upload' : 'url');
    } else {
      setFormData(emptyCharacterFormData(camp));
      setAvatarMode('url');
    }
    setUploadError(null);
    setFormError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, character?.id]);

  const handleAvatarFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Le fichier doit être une image (PNG, JPG, WebP, GIF, SVG, AVIF).');
      return;
    }

    setIsUploadingAvatar(true);
    setUploadError(null);
    try {
      const res = await campaignsApi.uploadCampaignImage(campaignId, file);
      setFormData((prev) => ({ ...prev, avatar: res.url }));
      setAvatarMode('upload');
      if (onToast) {
        onToast('Portrait téléversé avec succès !', 'success');
      }
    } catch (err: any) {
      setUploadError(err.message || 'Erreur lors du téléversement de l\'image.');
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handleAvatarFileUpload(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateCharacterForm(formData);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      if (character) {
        // Edit mode
        const payload = buildUpdateCharacterPayload(formData, isMj);
        const updated = await campaignsApi.updateCharacter(character.id, payload, campaignId);
        const effective: CampaignCharacter = {
          ...character,
          ...updated,
          persoFields: updated.persoFields ?? payload.persoFields ?? null,
          sheetValues: updated.sheetValues ?? payload.sheetValues ?? null,
          widgets: updated.widgets ?? payload.widgets ?? null,
        };
        await onSaved(effective, 'edit');
      } else {
        // Create mode (GM only)
        const payload = buildCreateCharacterPayload(formData);
        const created = await campaignsApi.createCharacter(campaignId, payload);
        await onSaved(created, 'create');
      }
      onClose();
    } catch (err: any) {
      setFormError(err.message || "Une erreur est survenue lors de l'enregistrement du personnage.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 relative my-auto">
        {/* Modal Header */}
        <div className="sticky top-0 bg-white/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 flex items-center justify-between z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              {character ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                {character ? `Éditer : ${character.name}` : 'Nouveau personnage'}
              </h2>
              <p className="text-xs text-slate-500">
                {character
                  ? 'Modifiez les informations et caractéristiques du personnage'
                  : 'Remplissez les informations pour ajouter un personnage à la campagne'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Content */}
        <form onSubmit={handleSubmit}>
          <div className="p-6 space-y-5">
            {formError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Nom & Concept */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Nom du personnage <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="ex: Kaelen, Strahd..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Concept / Archétype
                </label>
                <input
                  type="text"
                  value={formData.concept}
                  onChange={(e) => setFormData({ ...formData, concept: e.target.value })}
                  placeholder="ex: Guerrier nain, Mage..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                />
              </div>
            </div>

            {/* Avatar URL / Upload & Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Portrait / Avatar
                </label>
                <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setAvatarMode('upload')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                      avatarMode === 'upload'
                        ? 'bg-white text-indigo-600 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Uploader (Drag & Drop)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAvatarMode('url')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                      avatarMode === 'url'
                        ? 'bg-white text-indigo-600 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LinkIcon className="w-3 h-3" />
                    <span>URL Web</span>
                  </button>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="flex-1 space-y-2">
                  {avatarMode === 'url' ? (
                    <div className="relative">
                      <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="url"
                        value={formData.avatar}
                        onChange={(e) => setFormData({ ...formData, avatar: e.target.value })}
                        placeholder="https://..."
                        className="w-full pl-9 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                      />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png, image/jpeg, image/jpg, image/webp, image/gif, image/svg+xml, image/avif"
                        onChange={handleAvatarFileChange}
                        className="hidden"
                        id="character-avatar-file-input"
                      />

                      {/* Interactive Dropzone */}
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingAvatar(true);
                        }}
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingAvatar(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingAvatar(false);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingAvatar(false);
                          const file = e.dataTransfer.files?.[0];
                          if (file) handleAvatarFileUpload(file);
                        }}
                        onClick={() => fileInputRef.current?.click()}
                        className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition flex flex-col items-center justify-center gap-1.5 ${
                          isDraggingAvatar
                            ? 'border-indigo-600 bg-indigo-50/70 scale-[1.01]'
                            : formData.avatar
                            ? 'border-emerald-300 bg-emerald-50/20 hover:bg-emerald-50/40'
                            : 'border-slate-300 hover:border-indigo-400 bg-slate-50/50 hover:bg-indigo-50/20'
                        }`}
                      >
                        {isUploadingAvatar ? (
                          <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold py-2">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Téléversement du portrait en cours...</span>
                          </div>
                        ) : formData.avatar ? (
                          <div className="flex items-center justify-between w-full px-2 gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="text-xs font-medium text-slate-700 truncate font-mono">
                                {formData.avatar}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-indigo-600 font-semibold hover:underline">
                                Changer l'image
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFormData((prev) => ({ ...prev, avatar: '' }));
                                }}
                                className="text-xs text-rose-600 hover:text-rose-800 font-medium p-1 cursor-pointer"
                                title="Supprimer l'avatar"
                              >
                                Supprimer
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                              <Upload className="w-4 h-4" />
                            </div>
                            <div>
                              <p className="text-xs font-bold text-slate-800">
                                Glissez-déposez une image ici
                              </p>
                              <p className="text-[11px] text-slate-500">
                                ou <span className="text-indigo-600 font-semibold underline">parcourez vos fichiers</span>
                              </p>
                            </div>
                            <p className="text-[10px] text-slate-400">
                              PNG, JPG, WebP, GIF, SVG jusqu'à 10 Mo
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {uploadError && (
                    <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                  )}
                </div>

                {/* Live Preview Avatar (also drop target) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPreview(true);
                  }}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPreview(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPreview(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPreview(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleAvatarFileUpload(file);
                  }}
                  className={`w-16 h-16 rounded-2xl overflow-hidden bg-slate-100 border transition shrink-0 flex items-center justify-center shadow-xs relative ${
                    isDraggingPreview
                      ? 'border-indigo-600 ring-2 ring-indigo-400 bg-indigo-100/50'
                      : 'border-slate-200'
                  }`}
                  title="Glissez-déposez une image ici pour mettre à jour le portrait"
                >
                  {formData.avatar ? (
                    <img
                      src={formData.avatar}
                      alt="Preview"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <User className="w-7 h-7 text-slate-300" />
                  )}
                  {isDraggingPreview && (
                    <div className="absolute inset-0 bg-indigo-600/80 backdrop-blur-2xs flex items-center justify-center text-white">
                      <Upload className="w-5 h-5 animate-bounce" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* GM Only fields: Category & Player Assignment */}
            {isMj && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-indigo-50/50 border border-indigo-100">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Catégorie PNJ</span>
                  </label>
                  <select
                    value={formData.catId !== null ? String(formData.catId) : ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        catId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-3.5 py-2 bg-white border border-indigo-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Sans catégorie / Non classées --</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id ?? ''}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Joueur assigné (PJ)</span>
                  </label>
                  <select
                    value={formData.assignedUserId !== null ? String(formData.assignedUserId) : ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        assignedUserId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-3.5 py-2 bg-white border border-indigo-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Aucun (Personnage Non-Joueur) --</option>
                    {participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.username}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 flex items-center gap-3 pt-1">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.statut === 1}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          statut: e.target.checked ? 1 : 0,
                        })
                      }
                      className="w-4 h-4 accent-amber-600 cursor-pointer"
                    />
                    <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-900 uppercase tracking-wider">
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      Personnage privé
                    </span>
                  </label>
                  <span className="text-xs text-slate-500">
                    Invisible pour les joueurs dans la galerie et les recherches. Reste utilisable par le MJ dans les posts et sur les cartes.
                  </span>
                </div>
              </div>
            )}

            {/* Description publique */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-indigo-500" />
                <span>Description publique (Visible par tous)</span>
              </label>
              <WysiwygEditor
                value={formData.publicDescription}
                onChange={(val) => setFormData((prev) => ({ ...prev, publicDescription: val }))}
                placeholder="Histoire connue, apparence, personnalité..."
                minHeight="140px"
                onUploadImage={async (file) => {
                  const res = await campaignsApi.uploadCampaignImage(campaignId, file);
                  return res.url;
                }}
              />
            </div>

            {/* Notes privées / Secrets */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>Notes privées / Secrets (Visible uniquement par le MJ et le propriétaire)</span>
              </label>
              <WysiwygEditor
                value={formData.privateDescription}
                onChange={(val) => setFormData((prev) => ({ ...prev, privateDescription: val }))}
                placeholder="Secrets, objectifs cachés, faiblesses, informations sensibles..."
                minHeight="120px"
                onUploadImage={async (file) => {
                  const res = await campaignsApi.uploadCampaignImage(campaignId, file);
                  return res.url;
                }}
              />
            </div>

            {/* Fiche technique */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span>Fiche technique / Statistiques</span>
              </label>
              <WysiwygEditor
                value={formData.technical}
                onChange={(val) => setFormData((prev) => ({ ...prev, technical: val }))}
                placeholder="FOR: 14 (+2), DEX: 16 (+3), PV: 45/45, Compétences, Sorts..."
                minHeight="140px"
                onUploadImage={async (file) => {
                  const res = await campaignsApi.uploadCampaignImage(campaignId, file);
                  return res.url;
                }}
              />
            </div>

            {/* Feuille de personnage interactive */}
            {(() => {
              const sheetMode = resolveSheetMode({
                sheetMode: campaign?.sheetMode,
                templateHtml: campaign?.templateHtml,
                templateImg: campaign?.templateImg,
                templateFields: campaign?.templateFields,
              });

              if (sheetMode === 'programmed') {
                return (
                  <div className="space-y-2 pt-4 border-t border-slate-100" data-testid="programmed-sheet-fill">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-indigo-600" />
                      <span>Feuille de personnage</span>
                    </label>
                    <p className="text-xs text-slate-500">
                      Remplissez les champs de la fiche programmée de la campagne.
                    </p>
                    <ProgrammedSheetRenderer
                      definition={parseSheetDefinition(campaign?.sheetDefinition)}
                      values={formData.sheetValues}
                      mode="fill"
                      onValuesChange={(newValues) =>
                        setFormData((prev) => ({ ...prev, sheetValues: newValues }))
                      }
                    />
                  </div>
                );
              }

              if (!Boolean(
                campaign?.templateImg ||
                campaign?.templateHtml ||
                campaign?.sheetPages ||
                campaign?.templateFields ||
                character?.templateImg ||
                character?.templateHtml ||
                character?.templateFields
              )) return null;

              const hasCharacterTemplate = Boolean(
                character?.templateImg ||
                character?.templateHtml ||
                character?.templateFields
              );

              return (
                <div className="space-y-2 pt-4 border-t border-slate-100">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <LayoutTemplate className="w-4 h-4 text-indigo-600" />
                    <span>Feuille de personnage interactive</span>
                  </label>
                  <p className="text-xs text-slate-500">
                    Remplissez les valeurs des champs superposés sur le fond de la fiche.
                  </p>
                  <GraphicSheetPages
                    mode="fill"
                    sheetPages={hasCharacterTemplate ? null : campaign?.sheetPages}
                    legacyImg={character?.templateImg || campaign?.templateImg}
                    legacyHtml={character?.templateHtml || campaign?.templateHtml}
                    legacyFields={character?.templateFields || campaign?.templateFields}
                    canvasWidth={campaign?.width || '800px'}
                    values={formData.persoFields}
                    onValuesChange={(newValues) =>
                      setFormData((prev) => ({ ...prev, persoFields: newValues }))
                    }
                    textColor={campaign?.textColor}
                  />
                </div>
              );
            })()}

            {/* Widgets du personnage */}
            {formData.widgets && formData.widgets.length > 0 && (
              <div className="space-y-2 pt-4 border-t border-slate-100">
                <CharacterWidgetsEditor
                  widgets={formData.widgets}
                  onChange={(widgets) => setFormData((prev) => ({ ...prev, widgets }))}
                />
              </div>
            )}
          </div>

          {/* Modal Footer Actions */}
          <div className="sticky bottom-0 bg-slate-50 px-6 py-4 border-t border-slate-100 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold transition"
            >
              Annuler
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold transition shadow-xs hover:shadow-md cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Enregistrement...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{character ? 'Enregistrer les modifications' : 'Créer le personnage'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
