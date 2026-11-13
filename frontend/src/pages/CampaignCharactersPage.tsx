import React, {useEffect, useRef, useState} from 'react';
import {useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {useAuth} from '../contexts/AuthContext';
import {campaignsApi} from '../api/campaigns';
import {WysiwygEditor} from '../components/WysiwygEditor';
import {DiceTowerModal} from '../components/DiceTowerModal';
import {CampaignHeader} from '../components/CampaignHeader';
import {CampaignFooter} from '../components/CampaignFooter';
import {GraphicSheetPages} from '../components/GraphicSheetPages';
import {ProgrammedSheetRenderer} from '../components/ProgrammedSheetRenderer';
import {CharacterWidgetsRenderer} from '../components/CharacterWidgetsRenderer';
import {CharacterWidgetsEditor} from '../components/CharacterWidgetsEditor';
import {
  CampaignCharacter,
  CampaignCharactersData,
  CampaignParticipant,
  CampaignWidget,
  CreateCharacterPayload,
  UpdateCharacterPayload
} from '../types/campaign';
import {changeWidgetValue, mergeCharacterWidgets, serializeWidgets,} from '../utils/widgets';
import {parsePersoFields, serializePersoFields} from '../utils/character-sheet';
import {
  parseSheetDefinition,
  parseSheetValues,
  resolveSheetMode,
  serializeSheetValues,
} from '../utils/programmed-sheet';
import {getUserColorClass} from '../utils/user';
import { retryWithServiceWorkerRefresh } from '../utils/service-worker';
import {
  Activity,
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Edit2,
  Eye,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutTemplate,
  Link as LinkIcon,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';

interface CampaignCharactersPageProps {
  campaignId?: number;
  onBack?: () => void;
}

interface CharacterFormData {
  name: string;
  concept: string;
  avatar: string;
  catId: number | null;
  assignedUserId: number | null;
  statut: number;
  publicDescription: string;
  privateDescription: string;
  technical: string;
  persoFields: Record<string, string>;
  sheetValues: Record<string, string | number>;
  widgets: CampaignWidget[];
}

const emptyFormData: CharacterFormData = {
  name: '',
  concept: '',
  avatar: '',
  catId: null,
  assignedUserId: null,
  statut: 0,
  publicDescription: '',
  privateDescription: '',
  technical: '',
  persoFields: {},
  sheetValues: {},
  widgets: [],
};

export const CampaignCharactersPage: React.FC<CampaignCharactersPageProps> = ({
  campaignId,
  onBack,
}) => {
  const params = useParams<{ campaignId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const effectiveCampaignId = campaignId ?? (params.campaignId ? Number(params.campaignId) : 0);

  const charParam = searchParams.get('char') || searchParams.get('characterId');
  const editParam = searchParams.get('edit');

  const [data, setData] = useState<CampaignCharactersData | null>(null);
  const [participants, setParticipants] = useState<CampaignParticipant[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [selectedCharacter, setSelectedCharacter] = useState<CampaignCharacter | null>(null);
  const [isDiceTowerOpen, setIsDiceTowerOpen] = useState<boolean>(false);
  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);

  // Modal form state for character
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingCharacter, setEditingCharacter] = useState<CampaignCharacter | null>(null);
  const [formData, setFormData] = useState<CharacterFormData>(emptyFormData);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Modal state for categories
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<{ id: number; name: string; defaultCollapse: boolean } | null>(null);
  const [categoryFormData, setCategoryFormData] = useState<{ name: string; defaultCollapse: boolean }>({ name: '', defaultCollapse: false });
  const [categoryFormError, setCategoryFormError] = useState<string | null>(null);
  const [isSubmittingCategory, setIsSubmittingCategory] = useState<boolean>(false);

  // Delete confirmation modal state
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: 'character' | 'category';
    id: number;
    name: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Avatar upload / url state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarMode, setAvatarMode] = useState<'url' | 'upload'>('url');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState<boolean>(false);
  const [isDraggingPreview, setIsDraggingPreview] = useState<boolean>(false);

  const handleAvatarFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Le fichier doit être une image (PNG, JPG, WebP, GIF, SVG, AVIF).');
      return;
    }

    setIsUploadingAvatar(true);
    setUploadError(null);
    try {
      const res = await campaignsApi.uploadCampaignImage(effectiveCampaignId, file);
      setFormData((prev) => ({ ...prev, avatar: res.url }));
      setAvatarMode('upload');
      setToastMessage({ text: 'Portrait téléversé avec succès !', type: 'success' });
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

  const isMj = Boolean(
    data?.campaign?.userRole === 'mj' || (user && data?.campaign?.mjId === user.id)
  );
  const isPlayer = Boolean(user && data?.campaign?.userRole === 'player');
  const isCampaignMember = isMj || isPlayer;

  const canEditCharacter = (char: CampaignCharacter): boolean => {
    if (!user) return false;
    if (isMj) return true;
    return Boolean(char.userId !== null && char.userId === user.id);
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate('/my-campaigns');
    }
  };

  const fetchCharacters = async () => {
    if (!effectiveCampaignId) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await campaignsApi.getCampaignCharacters(effectiveCampaignId);
      setData(result);

      // Initialize collapsed categories
      const initialCollapse: Record<string, boolean> = {};
      result.categories.forEach((cat, idx) => {
        const catKey = cat.id !== null ? String(cat.id) : `custom-${idx}-${cat.name}`;
        initialCollapse[catKey] = cat.defaultCollapse;
      });
      setCollapsedCategories(initialCollapse);

      // Also load participants in background for character assignment
      try {
        const pList = await campaignsApi.getCampaignParticipants(effectiveCampaignId);
        setParticipants(pList);
      } catch {
        // Fallback: ignore if participant route fails
      }
    } catch (err: any) {
      setError(err.message || 'Impossible de charger les personnages de la campagne.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (effectiveCampaignId) {
      fetchCharacters();
    }
  }, [effectiveCampaignId]);

  // Handle opening character modal from URL query param (?char=... or ?characterId=...)
  // ?edit=1 ouvre en plus directement le personnage en édition (lien "Éditer" en nouvel onglet)
  useEffect(() => {
    if (data && charParam) {
      const charId = Number(charParam);
      if (!isNaN(charId)) {
        for (const cat of data.categories) {
          const found = cat.characters.find((c) => c.id === charId);
          if (found) {
            setSelectedCharacter(found);
            if (editParam === '1' && canEditCharacter(found)) {
              openEditForm(found);
            }
            break;
          }
        }
      }
      if (editParam === '1') {
        // Nettoie le paramètre pour ne pas rouvrir l'édition au rechargement des données
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete('edit');
            return next;
          },
          { replace: true }
        );
      }
    }
  }, [data, charParam, editParam]);

  // Handle escape key to close modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (deleteConfirm) {
          setDeleteConfirm(null);
        } else if (isCategoryModalOpen) {
          setIsCategoryModalOpen(false);
        } else if (isFormOpen) {
          setIsFormOpen(false);
        } else if (selectedCharacter) {
          setSelectedCharacter(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteConfirm, isCategoryModalOpen, isFormOpen, selectedCharacter]);

  // Auto-dismiss toast after 4s
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => {
        setToastMessage(null);
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const toggleCategory = (catKey: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catKey]: !prev[catKey],
    }));
  };

  const handleOpenCreate = () => {
    setEditingCharacter(null);
    setFormData({
      name: '',
      concept: '',
      avatar: '',
      catId: null,
      assignedUserId: null,
      statut: 0,
      publicDescription: '',
      privateDescription: '',
      technical: data?.campaign?.template || '',
      persoFields: {},
      sheetValues: {},
      widgets: mergeCharacterWidgets(data?.campaign?.widgets, null),
    });
    setAvatarMode('url');
    setUploadError(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (char: CampaignCharacter) => {
    setEditingCharacter(char);
    setFormData({
      name: char.name,
      concept: char.concept || '',
      avatar: char.avatar || '',
      catId: char.catId,
      assignedUserId: char.userId,
      statut: char.statut ?? 0,
      publicDescription: char.publicDescription || '',
      privateDescription: char.privateDescription || '',
      technical: char.technical || '',
      persoFields: parsePersoFields(char.persoFields),
      sheetValues: parseSheetValues(char.sheetValues),
      widgets: mergeCharacterWidgets(data?.campaign?.widgets, char.widgets),
    });
    setAvatarMode(char.avatar && char.avatar.startsWith('/files/') ? 'upload' : 'url');
    setUploadError(null);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (char: CampaignCharacter, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    openEditForm(char);
  };

  const handleUpdateSelectedCharacterWidget = async (widgetId: string, delta: number) => {
    if (!selectedCharacter) return;
    const currentWidgets = mergeCharacterWidgets(data?.campaign?.widgets, selectedCharacter.widgets);
    const updatedWidgets = changeWidgetValue(currentWidgets, widgetId, delta);
    const serialized = serializeWidgets(updatedWidgets);

    const updatedChar: CampaignCharacter = {
      ...selectedCharacter,
      widgets: serialized,
    };
    setSelectedCharacter(updatedChar);

    if (data) {
      setData({
        ...data,
        categories: data.categories.map((cat) => ({
          ...cat,
          characters: cat.characters.map((c) =>
            c.id === selectedCharacter.id ? { ...c, widgets: serialized } : c
          ),
        })),
      });
    }

    try {
      await campaignsApi.updateCharacter(selectedCharacter.id, { widgets: serialized }, effectiveCampaignId);
    } catch (err) {
      console.error('Erreur lors de la mise à jour des widgets:', err);
      await fetchCharacters();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formData.name.trim();
    if (!trimmedName) {
      setFormError('Le nom du personnage est obligatoire.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const serializedPersoFields = serializePersoFields(formData.persoFields);
      const serializedWidgets = serializeWidgets(formData.widgets);
      const serializedSheetValues = serializeSheetValues(formData.sheetValues);

      if (editingCharacter) {
        // Edit mode
        const payload: UpdateCharacterPayload = {
          name: trimmedName,
          concept: formData.concept.trim(),
          avatar: formData.avatar.trim(),
          publicDescription: formData.publicDescription,
          privateDescription: formData.privateDescription,
          technical: formData.technical,
          persoFields: serializedPersoFields,
          sheetValues: serializedSheetValues,
          widgets: serializedWidgets,
        };

        if (isMj) {
          payload.catId = formData.catId;
          payload.assignedUserId = formData.assignedUserId;
          payload.statut = formData.statut;
        }

        const updated = await campaignsApi.updateCharacter(
          editingCharacter.id,
          payload,
          effectiveCampaignId
        );

        setToastMessage({
          text: `Le personnage « ${updated.name} » a été mis à jour avec succès.`,
          type: 'success',
        });

        // Update selectedCharacter if currently open in detail modal
        if (selectedCharacter && selectedCharacter.id === editingCharacter.id) {
          setSelectedCharacter({
            ...selectedCharacter,
            ...updated,
            name: updated.name,
            concept: updated.concept,
            avatar: updated.avatar,
            publicDescription: updated.publicDescription,
            privateDescription: updated.privateDescription,
            technical: updated.technical,
            persoFields: updated.persoFields ?? serializedPersoFields,
            sheetValues: updated.sheetValues ?? serializedSheetValues,
            widgets: updated.widgets ?? serializedWidgets,
            catId: updated.catId,
            userId: updated.userId,
          });
        }
      } else {
        // Create mode (GM only)
        const payload: CreateCharacterPayload = {
          name: trimmedName,
          concept: formData.concept.trim(),
          avatar: formData.avatar.trim(),
          catId: formData.catId,
          assignedUserId: formData.assignedUserId,
          statut: formData.statut,
          publicDescription: formData.publicDescription,
          privateDescription: formData.privateDescription,
          technical: formData.technical,
          persoFields: serializedPersoFields,
          widgets: serializedWidgets,
        };

        const created = await campaignsApi.createCharacter(effectiveCampaignId, payload);

        setToastMessage({
          text: `Le personnage « ${created.name} » a été créé avec succès !`,
          type: 'success',
        });
      }

      setIsFormOpen(false);
      await fetchCharacters();
    } catch (err: any) {
      setFormError(err.message || "Une erreur est survenue lors de l'enregistrement du personnage.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Category management handlers
  const handleOpenCreateCategory = () => {
    setEditingCategory(null);
    setCategoryFormData({ name: '', defaultCollapse: false });
    setCategoryFormError(null);
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (
    cat: { id: number; name: string; defaultCollapse: boolean },
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setEditingCategory(cat);
    setCategoryFormData({ name: cat.name, defaultCollapse: cat.defaultCollapse });
    setCategoryFormError(null);
    setIsCategoryModalOpen(true);
  };

  const handleCategoryFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = categoryFormData.name.trim();
    if (!trimmed) {
      setCategoryFormError('Le nom de la catégorie est obligatoire.');
      return;
    }

    setIsSubmittingCategory(true);
    setCategoryFormError(null);

    try {
      if (editingCategory) {
        await campaignsApi.updateCategory(
          editingCategory.id,
          { name: trimmed, defaultCollapse: categoryFormData.defaultCollapse },
          effectiveCampaignId
        );
        setToastMessage({
          text: `La catégorie « ${trimmed} » a été modifiée avec succès.`,
          type: 'success',
        });
      } else {
        await campaignsApi.createCategory(effectiveCampaignId, {
          name: trimmed,
          defaultCollapse: categoryFormData.defaultCollapse,
        });
        setToastMessage({
          text: `La catégorie « ${trimmed} » a été créée avec succès.`,
          type: 'success',
        });
      }

      setIsCategoryModalOpen(false);
      await fetchCharacters();
    } catch (err: any) {
      setCategoryFormError(
        err.message || "Une erreur est survenue lors de l'enregistrement de la catégorie."
      );
    } finally {
      setIsSubmittingCategory(false);
    }
  };

  // Delete handlers
  const handleOpenDeleteCharacter = (
    char: { id: number; name: string },
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setDeleteConfirm({
      type: 'character',
      id: char.id,
      name: char.name,
    });
  };

  const handleOpenDeleteCategory = (
    cat: { id: number; name: string },
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setDeleteConfirm({
      type: 'category',
      id: cat.id,
      name: cat.name,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirm) return;
    setIsDeleting(true);

    try {
      if (deleteConfirm.type === 'character') {
        await campaignsApi.deleteCharacter(deleteConfirm.id, effectiveCampaignId);
        setToastMessage({
          text: `Le personnage « ${deleteConfirm.name} » a été supprimé.`,
          type: 'success',
        });
        if (selectedCharacter && selectedCharacter.id === deleteConfirm.id) {
          setSelectedCharacter(null);
        }
      } else {
        await campaignsApi.deleteCategory(deleteConfirm.id, effectiveCampaignId);
        setToastMessage({
          text: `La catégorie « ${deleteConfirm.name} » a été supprimée. Les personnages associés sont désormais Non classés.`,
          type: 'success',
        });
      }

      setDeleteConfirm(null);
      await fetchCharacters();
    } catch (err: any) {
      setToastMessage({
        text: err.message || 'Une erreur est survenue lors de la suppression.',
        type: 'error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <RefreshCw className="w-8 h-8 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-600 font-medium text-sm">Chargement de la galerie de personnages...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 bg-white border border-red-200 rounded-2xl shadow-xs text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Erreur</h2>
        <p className="text-slate-600 text-sm">{error || 'Campagne introuvable'}</p>
        <div className="pt-2 flex justify-center gap-3">
          <button
            onClick={() => retryWithServiceWorkerRefresh(fetchCharacters)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition"
          >
            Réessayer
          </button>
          <button
            onClick={handleBack}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
          >
            Retour aux campagnes
          </button>
        </div>
      </div>
    );
  }

  const { campaign, categories } = data;

  // Custom campaign CSS theme colors
  const campaignStyles = {
    '--pensee-color': campaign.penseeColor || '#8844CC',
    '--dialogue-color': campaign.dialogueColor || '#4488CC',
    '--rp1-color': campaign.rp1Color || '#ff6600',
    '--rp2-color': campaign.rp2Color || '#5EFF6C',
    '--color-pensee': campaign.penseeColor || '#8844CC',
    '--color-dialogue': campaign.dialogueColor || '#4488CC',
    '--color-rp1': campaign.rp1Color || '#ff6600',
    '--color-rp2': campaign.rp2Color || '#5EFF6C',
    '--hr-image': campaign.hr ? `url(${campaign.hr})` : 'none',
  } as React.CSSProperties;

  // Filter categories and characters by search query
  const query = searchQuery.trim().toLowerCase();
  const filteredCategories = categories.map((cat) => {
    if (!query) return cat;
    const filteredChars = cat.characters.filter(
      (char) =>
        char.name.toLowerCase().includes(query) ||
        char.concept.toLowerCase().includes(query) ||
        (char.userName && char.userName.toLowerCase().includes(query))
    );
    return {
      ...cat,
      characters: filteredChars,
    };
  }).filter((cat) => !query || cat.characters.length > 0);

  // Available defined categories for the form (excluding virtual ones)
  const availableCategories = categories.filter((c) => c.id !== null);

  return (
    <div className="space-y-6" style={campaignStyles}>
      {/* Toast notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 animate-in slide-in-from-bottom-5 duration-200">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl border flex items-center gap-3 text-sm font-semibold ${
              toastMessage.type === 'success'
                ? 'bg-emerald-900 text-emerald-100 border-emerald-700'
                : 'bg-rose-900 text-rose-100 border-rose-700'
            }`}
          >
            {toastMessage.type === 'success' ? (
              <Check className="w-5 h-5 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}

      {/* Navigation Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm text-slate-500">

        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isMj && (
            <>
              <button
                onClick={() => navigate(`/campaigns/${effectiveCampaignId}/edit`)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white text-slate-700 hover:text-indigo-600 hover:bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs cursor-pointer"
                title="Modifier la configuration générale de la campagne"
              >
                <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                <span>Configurer</span>
              </button>

              <button
                onClick={() => setIsAdminMode(!isAdminMode)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs cursor-pointer ${
                  isAdminMode
                    ? 'bg-amber-600 text-white hover:bg-amber-700 ring-2 ring-amber-300'
                    : 'bg-white text-slate-700 hover:text-indigo-600 hover:bg-slate-50 border border-slate-200'
                }`}
                title="Activer ou désactiver le mode administration de la galerie"
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>{isAdminMode ? 'Ne plus administrer' : 'Administrer'}</span>
              </button>

              <button
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs sm:text-sm font-bold transition shadow-xs hover:shadow-md cursor-pointer"
                title="Créer un nouveau personnage dans la campagne"
              >
                <Plus className="w-4 h-4" />
                <span>Nouveau personnage</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Admin Mode Bar banner */}
      {isAdminMode && isMj && (
        <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500 text-white rounded-xl shadow-xs">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <span>Administration de la Galerie</span>
              </h3>
              <p className="text-xs text-amber-800">
                Créez, modifiez ou supprimez des catégories de PNJ et gérez les fiches de personnages de la campagne.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <button
              onClick={handleOpenCreateCategory}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs cursor-pointer"
              title="Créer une nouvelle catégorie de PNJ"
            >
              <Plus className="w-4 h-4" />
              <span>Créer une catégorie</span>
            </button>

            <button
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs sm:text-sm font-semibold transition shadow-xs cursor-pointer"
              title="Créer un nouveau personnage"
            >
              <Plus className="w-4 h-4" />
              <span>Nouveau personnage</span>
            </button>
          </div>
        </div>
      )}

      {/* Campaign Header */}
      <CampaignHeader
        campaign={campaign}
        activeTab="characters"
        onOpenDiceTower={() => setIsDiceTowerOpen(true)}
      />

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un personnage, concept ou joueur..."
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="text-xs text-slate-500 w-full sm:w-auto text-right flex items-center justify-end gap-2">
          <span>
            Affichage de <strong>{filteredCategories.reduce((s, c) => s + c.characters.length, 0)}</strong> personnage(s)
          </span>
        </div>
      </div>

      {/* Characters Categories List */}
      {filteredCategories.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center shadow-xs space-y-3">
          <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">Aucun personnage trouvé</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {searchQuery
              ? `Aucun personnage ne correspond à votre recherche « ${searchQuery} ».`
              : 'Aucun personnage n’est encore enregistré dans cette campagne.'}
          </p>
          {isMj && (
            <div className="pt-2">
              <button
                onClick={handleOpenCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Créer le premier personnage</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {filteredCategories.map((category, catIdx) => {
            const catKey = category.id !== null ? String(category.id) : `custom-${catIdx}-${category.name}`;
            const isCollapsed = collapsedCategories[catKey];

            return (
              <div
                key={catKey}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs transition duration-200"
              >
                {/* Category Header */}
                <div
                  style={{
                    backgroundColor: campaign.sidebarColor || undefined,
                    color: campaign.linkSidebarColor || undefined,
                  }}
                  className="w-full px-5 py-3.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between transition group cursor-pointer select-none"
                  onClick={() => toggleCategory(catKey)}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <FolderOpen
                      className="w-5 h-5 shrink-0 transition-transform group-hover:scale-105"
                      style={{ color: campaign.linkSidebarColor || undefined }}
                    />
                    <h2
                      className="font-bold text-sm sm:text-base tracking-tight truncate"
                      style={{ color: campaign.linkSidebarColor || undefined }}
                    >
                      {category.name}
                    </h2>
                    <span
                      className="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
                      style={{
                        backgroundColor: campaign.sidebarColor
                          ? 'rgba(255, 255, 255, 0.2)'
                          : 'rgba(0, 0, 0, 0.06)',
                        color: campaign.linkSidebarColor || undefined,
                      }}
                    >
                      {category.characters.length} personnage{category.characters.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Admin Category Actions for defined categories */}
                    {isMj && isAdminMode && category.id !== null && (
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={(e) =>
                            handleOpenEditCategory(
                              {
                                id: category.id!,
                                name: category.name,
                                defaultCollapse: category.defaultCollapse,
                              },
                              e
                            )
                          }
                          className="p-1.5 rounded-lg bg-white/80 hover:bg-white text-slate-700 hover:text-indigo-600 shadow-2xs transition cursor-pointer"
                          title="Modifier cette catégorie"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) =>
                            handleOpenDeleteCategory(
                              {
                                id: category.id!,
                                name: category.name,
                              },
                              e
                            )
                          }
                          className="p-1.5 rounded-lg bg-white/80 hover:bg-white text-slate-700 hover:text-rose-600 shadow-2xs transition cursor-pointer"
                          title="Supprimer cette catégorie"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      className="p-1 rounded hover:bg-black/10 transition"
                      style={{ color: campaign.linkSidebarColor || undefined }}
                    >
                      {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Category Characters Grid */}
                {!isCollapsed && (
                  <div className="p-5">
                    {category.characters.length === 0 ? (
                      <p className="text-xs sm:text-sm text-slate-400 italic text-center py-6">
                        Aucun personnage dans cette catégorie.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
                        {category.characters.map((character) => {
                          const isPJ = character.isPlayer;
                          const canEdit = canEditCharacter(character);

                          return (
                            <div
                              key={character.id}
                              onClick={() => setSelectedCharacter(character)}
                              className="group bg-slate-50/70 hover:bg-white border border-slate-200/80 hover:border-indigo-400 rounded-2xl p-4 transition-all duration-200 shadow-2xs hover:shadow-md cursor-pointer flex flex-col justify-between relative"
                            >
                              <div>
                                {/* Character Avatar / Image Container */}
                                <div className="aspect-square w-full rounded-xl overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 border border-slate-200/60 mb-3.5 relative flex items-center justify-center group-hover:ring-2 group-hover:ring-indigo-500/30 transition">
                                  {character.avatar ? (
                                    <img
                                      src={character.avatar}
                                      alt={character.name}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                        const parent = (e.target as HTMLElement).parentElement;
                                        if (parent) {
                                          const fallback = parent.querySelector('.avatar-fallback');
                                          if (fallback) (fallback as HTMLElement).style.display = 'flex';
                                        }
                                      }}
                                    />
                                  ) : null}

                                  {/* Fallback Icon if avatar missing or broken */}
                                  <div
                                    className={`avatar-fallback w-full h-full flex flex-col items-center justify-center text-slate-400 bg-slate-100 ${
                                      character.avatar ? 'hidden' : 'flex'
                                    }`}
                                  >
                                    <User className="w-12 h-12 text-slate-300 mb-1" />
                                    <span className="text-[11px] font-medium text-slate-400">Sans portrait</span>
                                  </div>

                                  {/* Badges */}
                                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                                    {character.statut === 1 && (
                                      <span
                                        className="p-1.5 rounded-md bg-amber-500/90 text-white backdrop-blur-xs shadow-xs"
                                        title="Personnage privé (visible uniquement par le MJ et son propriétaire)"
                                      >
                                        <Lock className="w-3 h-3" />
                                      </span>
                                    )}
                                    {isPJ ? (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600/90 text-white backdrop-blur-xs shadow-xs uppercase tracking-wider">
                                        PJ
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-800/80 text-slate-200 backdrop-blur-xs shadow-xs uppercase tracking-wider">
                                        PNJ
                                      </span>
                                    )}
                                  </div>

                                  {/* Actions overlay on avatar (Delete / Edit) */}
                                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                                    {isMj && (
                                      <button
                                        type="button"
                                        onClick={(e) =>
                                          handleOpenDeleteCharacter(
                                            { id: character.id, name: character.name },
                                            e
                                          )
                                        }
                                        className="p-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-700 hover:text-rose-600 shadow-md backdrop-blur-xs transition transform hover:scale-110 cursor-pointer"
                                        title="Supprimer ce personnage"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {canEdit && (
                                      <button
                                        type="button"
                                        onClick={(e) => handleOpenEdit(character, e)}
                                        className="p-1.5 rounded-lg bg-white/90 hover:bg-white text-slate-700 hover:text-indigo-600 shadow-md backdrop-blur-xs transition transform hover:scale-110 cursor-pointer"
                                        title="Éditer ce personnage"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Character Name & Concept */}
                                <div className="space-y-1">
                                  <h3 className="font-bold text-sm sm:text-base text-slate-900 group-hover:text-indigo-600 transition truncate">
                                    {character.name}
                                  </h3>
                                  <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                                    {character.concept || 'Aucun concept défini'}
                                  </p>
                                </div>
                              </div>

                              {/* Character Card Widgets Preview */}
                              {(() => {
                                const isOwner = Boolean(user && character.userId === user.id);
                                const canSeeWidgets = isMj || isOwner;
                                if (!canSeeWidgets) return null;
                                const charWidgets = mergeCharacterWidgets(data?.campaign?.widgets, character.widgets);
                                if (charWidgets.length === 0) return null;

                                return (
                                  <div className="mt-2.5 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                                    <CharacterWidgetsRenderer
                                      widgets={charWidgets}
                                      isEditable={false}
                                      variant="card"
                                    />
                                  </div>
                                );
                              })()}

                              {/* Footer Meta: Player Username if PJ */}
                              <div className="mt-3.5 pt-3 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-400">
                                {isPJ && character.userName ? (
                                  <span className="truncate max-w-[130px]">
                                    Joueur : <strong className={getUserColorClass(character.userProfil, 'text-slate-700')}>{character.userName}</strong>
                                  </span>
                                ) : (
                                  <span className="italic text-slate-400">PNJ</span>
                                )}

                                <span className="text-indigo-600 font-semibold group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5 text-xs">
                                  Détails &rarr;
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Character Full Detail Modal */}
      {selectedCharacter && !isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 relative my-auto">
            {/* Modal Header Bar with Close Button & Edit Button */}
            <div className="sticky top-0 bg-white/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {selectedCharacter.isPlayer ? 'Personnage Joueur' : 'Personnage Non-Joueur'}
                </span>
                {selectedCharacter.categoryName && (
                  <span className="px-2.5 py-0.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700">
                    {selectedCharacter.categoryName}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isMj && (
                  <button
                    onClick={() =>
                      handleOpenDeleteCharacter({
                        id: selectedCharacter.id,
                        name: selectedCharacter.name,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold transition border border-rose-200 cursor-pointer"
                    title="Supprimer la fiche du personnage"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer</span>
                  </button>
                )}

                {canEditCharacter(selectedCharacter) && (
                  <a
                    href={`/campaigns/${effectiveCampaignId}/characters?char=${selectedCharacter.id}&edit=1`}
                    onClick={(e) => {
                      // Allow default behavior for Ctrl+Click, Shift+Click, middle click (button 1), or right-click (button 2)
                      if (e.ctrlKey || e.shiftKey || e.metaKey || e.button === 1 || e.button === 2) {
                        return;
                      }
                      e.preventDefault();
                      handleOpenEdit(selectedCharacter);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition border border-indigo-200 cursor-pointer"
                    title="Modifier la fiche du personnage"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Éditer</span>
                  </a>
                )}

                <button
                  onClick={() => setSelectedCharacter(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                  title="Fermer la fiche"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6">
              {/* Character Header Info */}
              <div className="flex flex-col sm:flex-row gap-5 items-start">
                <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 shadow-xs flex items-center justify-center">
                  {selectedCharacter.avatar ? (
                    <img
                      src={selectedCharacter.avatar}
                      alt={selectedCharacter.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                        const parent = (e.target as HTMLElement).parentElement;
                        if (parent) {
                          const fb = parent.querySelector('.modal-avatar-fallback');
                          if (fb) (fb as HTMLElement).style.display = 'flex';
                        }
                      }}
                    />
                  ) : null}
                  <div
                    className={`modal-avatar-fallback w-full h-full flex flex-col items-center justify-center text-slate-300 ${
                      selectedCharacter.avatar ? 'hidden' : 'flex'
                    }`}
                  >
                    <User className="w-12 h-12" />
                  </div>
                </div>

                <div className="space-y-2 flex-1 min-w-0">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                    {selectedCharacter.name}
                  </h2>

                  {selectedCharacter.concept && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 text-xs font-semibold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{selectedCharacter.concept}</span>
                    </div>
                  )}

                  {selectedCharacter.isPlayer && selectedCharacter.userName && (
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium pt-1">
                      <User className="w-4 h-4 text-slate-400" />
                      <span>Joueur assigné :</span>
                      <strong className={getUserColorClass(selectedCharacter.userProfil, 'text-slate-800 font-semibold')}>
                        {selectedCharacter.userName}
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Public Description */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-indigo-500" />
                  <span>Description publique</span>
                </h3>
                {selectedCharacter.publicDescription ? (
                  <div
                    className="wysiwyg-content p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-sm text-slate-700 leading-relaxed max-w-none"
                    dangerouslySetInnerHTML={{ __html: selectedCharacter.publicDescription }}
                  />
                ) : (
                  <p className="text-xs text-slate-400 italic bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                    Aucune description publique disponible pour ce personnage.
                  </p>
                )}
              </div>

              {/* Private Description (Only for MJ or Character Owner) */}
              {selectedCharacter.privateDescription !== undefined && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-500" />
                    <span>Notes privées / Secrets (Visible MJ & propriétaire)</span>
                  </h3>
                  {selectedCharacter.privateDescription ? (
                    <div
                      className="wysiwyg-content p-4 rounded-xl bg-amber-50/60 border border-amber-200 text-sm text-amber-950 leading-relaxed max-w-none"
                      dangerouslySetInnerHTML={{ __html: selectedCharacter.privateDescription }}
                    />
                  ) : (
                    <p className="text-xs text-amber-700/70 italic bg-amber-50/30 p-4 rounded-xl border border-amber-100">
                      Aucune note privée renseignée.
                    </p>
                  )}
                </div>
              )}

              {/* Technical Details */}
              {selectedCharacter.technical !== undefined && selectedCharacter.technical && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-slate-500" />
                    <span>Fiche technique / Statistiques</span>
                  </h3>
                  <div
                    className="wysiwyg-content p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 leading-relaxed max-w-none"
                    dangerouslySetInnerHTML={{ __html: selectedCharacter.technical }}
                  />
                </div>
              )}

              {/* Widgets Section (Visible MJ & propriétaire) */}
              {(() => {
                const isOwner = Boolean(user && selectedCharacter.userId === user.id);
                const canSeeWidgets = isMj || isOwner;
                if (!canSeeWidgets) return null;
                const charWidgets = mergeCharacterWidgets(data?.campaign?.widgets, selectedCharacter.widgets);
                if (charWidgets.length === 0) return null;

                return (
                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-indigo-600" />
                      <span>Widgets & Compteurs</span>
                    </h3>
                    <CharacterWidgetsRenderer
                      widgets={charWidgets}
                      isEditable={isMj || isOwner}
                      onUpdateWidget={handleUpdateSelectedCharacterWidget}
                      variant="full"
                    />
                  </div>
                );
              })()}

              {/* Character Sheet (Visible MJ & propriétaire) */}
              {(() => {
                const isOwner = Boolean(user && selectedCharacter.userId === user.id);
                if (!(isMj || isOwner)) return null;
                const sheetMode = resolveSheetMode({
                  sheetMode: data?.campaign?.sheetMode,
                  templateHtml: data?.campaign?.templateHtml,
                  templateImg: data?.campaign?.templateImg,
                  templateFields: data?.campaign?.templateFields,
                });

                if (sheetMode === 'programmed') {
                  return (
                    <div className="space-y-2 pt-2 border-t border-slate-100" data-testid="programmed-sheet-detail">
                      <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        <span>Feuille de personnage</span>
                      </h3>
                      <ProgrammedSheetRenderer
                        definition={parseSheetDefinition(data?.campaign?.sheetDefinition)}
                        values={parseSheetValues(selectedCharacter.sheetValues)}
                        mode="read-only"
                      />
                    </div>
                  );
                }

                if (!Boolean(
                  selectedCharacter.templateImg ||
                  selectedCharacter.templateHtml ||
                  data?.campaign?.sheetPages ||
                  data?.campaign?.templateImg ||
                  data?.campaign?.templateHtml ||
                  data?.campaign?.templateFields ||
                  selectedCharacter.templateFields
                )) return null;

                const hasCharacterTemplate = Boolean(
                  selectedCharacter.templateImg ||
                  selectedCharacter.templateHtml ||
                  selectedCharacter.templateFields
                );

                return (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <LayoutTemplate className="w-4 h-4 text-indigo-600" />
                      <span>Feuille de personnage</span>
                    </h3>
                    <GraphicSheetPages
                      mode="read-only"
                      sheetPages={hasCharacterTemplate ? null : data?.campaign?.sheetPages}
                      legacyImg={selectedCharacter.templateImg || data?.campaign?.templateImg}
                      legacyHtml={selectedCharacter.templateHtml || data?.campaign?.templateHtml}
                      legacyFields={selectedCharacter.templateFields || data?.campaign?.templateFields}
                      canvasWidth={data?.campaign?.width || '800px'}
                      persoFields={selectedCharacter.persoFields}
                      textColor={data?.campaign?.textColor}
                    />
                  </div>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="sticky bottom-0 bg-slate-50 px-6 py-3.5 border-t border-slate-100 flex justify-between items-center">
              <div>
                {canEditCharacter(selectedCharacter) && (
                  <button
                    onClick={() => handleOpenEdit(selectedCharacter)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Modifier la fiche</span>
                  </button>
                )}
              </div>
              <button
                onClick={() => setSelectedCharacter(null)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition shadow-xs cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Character Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 relative my-auto">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white/95 backdrop-blur-md px-6 py-4 border-b border-slate-100 flex items-center justify-between z-10">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  {editingCharacter ? <Edit2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900">
                    {editingCharacter ? `Éditer : ${editingCharacter.name}` : 'Nouveau personnage'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {editingCharacter
                      ? 'Modifiez les informations et caractéristiques du personnage'
                      : 'Remplissez les informations pour ajouter un personnage à la campagne'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                title="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form Content */}
            <form onSubmit={handleFormSubmit}>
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
                        {availableCategories.map((cat) => (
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
                      const res = await campaignsApi.uploadCampaignImage(effectiveCampaignId, file);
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
                      const res = await campaignsApi.uploadCampaignImage(effectiveCampaignId, file);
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
                      const res = await campaignsApi.uploadCampaignImage(effectiveCampaignId, file);
                      return res.url;
                    }}
                  />
                </div>

                {/* Feuille de personnage interactive */}
                {(() => {
                  const sheetMode = resolveSheetMode({
                    sheetMode: data?.campaign?.sheetMode,
                    templateHtml: data?.campaign?.templateHtml,
                    templateImg: data?.campaign?.templateImg,
                    templateFields: data?.campaign?.templateFields,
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
                          definition={parseSheetDefinition(data?.campaign?.sheetDefinition)}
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
                    data?.campaign?.templateImg ||
                    data?.campaign?.templateHtml ||
                    data?.campaign?.sheetPages ||
                    data?.campaign?.templateFields ||
                    editingCharacter?.templateImg ||
                    editingCharacter?.templateHtml ||
                    editingCharacter?.templateFields
                  )) return null;

                  const hasCharacterTemplate = Boolean(
                    editingCharacter?.templateImg ||
                    editingCharacter?.templateHtml ||
                    editingCharacter?.templateFields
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
                        sheetPages={hasCharacterTemplate ? null : data?.campaign?.sheetPages}
                        legacyImg={editingCharacter?.templateImg || data?.campaign?.templateImg}
                        legacyHtml={editingCharacter?.templateHtml || data?.campaign?.templateHtml}
                        legacyFields={editingCharacter?.templateFields || data?.campaign?.templateFields}
                        canvasWidth={data?.campaign?.width || '800px'}
                        values={formData.persoFields}
                        onValuesChange={(newValues) =>
                          setFormData((prev) => ({ ...prev, persoFields: newValues }))
                        }
                        textColor={data?.campaign?.textColor}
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
                  onClick={() => setIsFormOpen(false)}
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
                      <span>{editingCharacter ? 'Enregistrer les modifications' : 'Créer le personnage'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Footer de campagne : mêmes boutons que le header */}
      <CampaignFooter
        campaign={campaign}
        activeTab="characters"
        onOpenDiceTower={() => setIsDiceTowerOpen(true)}
      />

      {/* Modal: Création / Modification de catégorie de PNJ */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-slate-900 text-base">
                  {editingCategory ? 'Modifier la catégorie' : 'Nouvelle catégorie de PNJ'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCategoryFormSubmit} className="p-6 space-y-4">
              {categoryFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{categoryFormError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Nom de la catégorie <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={categoryFormData.name}
                  onChange={(e) =>
                    setCategoryFormData((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Ex : Alliés, Ennemis, Garde royale, Marchands..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
                  autoFocus
                />
              </div>

              <div className="pt-1">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={categoryFormData.defaultCollapse}
                    onChange={(e) =>
                      setCategoryFormData((prev) => ({
                        ...prev,
                        defaultCollapse: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 text-indigo-600 rounded-md border-slate-300 focus:ring-indigo-500"
                  />
                  <span className="text-sm text-slate-700 font-medium">
                    Repliée par défaut à l'ouverture de la galerie
                  </span>
                </label>
              </div>

              <div className="pt-4 flex justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  disabled={isSubmittingCategory}
                  className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCategory}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold transition shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingCategory ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Enregistrement...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>{editingCategory ? 'Enregistrer' : 'Créer'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de confirmation de suppression */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-100 rounded-2xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {deleteConfirm.type === 'character'
                    ? 'Supprimer le personnage'
                    : 'Supprimer la catégorie'}
                </h3>
                <p className="text-xs text-slate-500">
                  Cette confirmation est demandée par mesure de sécurité.
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer{' '}
              {deleteConfirm.type === 'character' ? 'le personnage' : 'la catégorie'} «{' '}
              <strong className="text-slate-900">{deleteConfirm.name}</strong> » ?
              {deleteConfirm.type === 'category'
                ? ' Les personnages qui s’y trouvent ne seront pas supprimés et deviendront « Non classés ».'
                : ' Cette action est irréversible.'}
            </p>

            <div className="pt-2 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                disabled={isDeleting}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Suppression...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Supprimer</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Tour à dés */}
      {isCampaignMember && (
        <DiceTowerModal
          isOpen={isDiceTowerOpen}
          onClose={() => setIsDiceTowerOpen(false)}
          campaignId={effectiveCampaignId}
          campaignName={data?.campaign?.name}
          isMj={isMj}
        />
      )}
    </div>
  );
};
