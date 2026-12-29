import type {
  CampaignCharacter,
  CampaignSummary,
  CampaignWidget,
  CreateCharacterPayload,
  UpdateCharacterPayload,
} from '../types/campaign.js';
import { mergeCharacterWidgets, serializeWidgets } from './widgets.js';
import { parsePersoFields, serializePersoFields } from './character-sheet.js';
import { parseSheetValues, serializeSheetValues } from './programmed-sheet.js';

/**
 * Données du formulaire de création / édition d'un personnage.
 * Partagé entre la galerie des personnages et la modale de détail.
 */
export interface CharacterFormData {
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

/**
 * Données initiales du formulaire en mode création.
 * La fiche technique est pré-remplie avec le template de la campagne
 * et les widgets avec ceux définis au niveau campagne.
 */
export function emptyCharacterFormData(campaign?: CampaignSummary | null): CharacterFormData {
  return {
    name: '',
    concept: '',
    avatar: '',
    catId: null,
    assignedUserId: null,
    statut: 0,
    publicDescription: '',
    privateDescription: '',
    technical: campaign?.template || '',
    persoFields: {},
    sheetValues: {},
    widgets: mergeCharacterWidgets(campaign?.widgets, null),
  };
}

/**
 * Construit les données du formulaire en mode édition à partir
 * d'un personnage existant et de la campagne (pour les widgets).
 */
export function characterToFormData(
  character: CampaignCharacter,
  campaign?: CampaignSummary | null
): CharacterFormData {
  return {
    name: character.name,
    concept: character.concept || '',
    avatar: character.avatar || '',
    catId: character.catId,
    assignedUserId: character.userId,
    statut: character.statut ?? 0,
    publicDescription: character.publicDescription || '',
    privateDescription: character.privateDescription || '',
    technical: character.technical || '',
    persoFields: parsePersoFields(character.persoFields),
    sheetValues: parseSheetValues(character.sheetValues),
    widgets: mergeCharacterWidgets(campaign?.widgets, character.widgets),
  };
}

/**
 * Valide le formulaire. Retourne le message d'erreur ou null si valide.
 */
export function validateCharacterForm(formData: CharacterFormData): string | null {
  if (!formData.name.trim()) {
    return 'Le nom du personnage est obligatoire.';
  }
  return null;
}

/**
 * Construit le payload de mise à jour d'un personnage.
 * Les champs d'administration (catégorie, joueur assigné, statut privé)
 * ne sont inclus que pour le MJ.
 */
export function buildUpdateCharacterPayload(
  formData: CharacterFormData,
  isMj: boolean
): UpdateCharacterPayload {
  const payload: UpdateCharacterPayload = {
    name: formData.name.trim(),
    concept: formData.concept.trim(),
    avatar: formData.avatar.trim(),
    publicDescription: formData.publicDescription,
    privateDescription: formData.privateDescription,
    technical: formData.technical,
    persoFields: serializePersoFields(formData.persoFields),
    sheetValues: serializeSheetValues(formData.sheetValues),
    widgets: serializeWidgets(formData.widgets),
  };

  if (isMj) {
    payload.catId = formData.catId;
    payload.assignedUserId = formData.assignedUserId;
    payload.statut = formData.statut;
  }

  return payload;
}

/**
 * Construit le payload de création d'un personnage (MJ uniquement).
 */
export function buildCreateCharacterPayload(formData: CharacterFormData): CreateCharacterPayload {
  return {
    name: formData.name.trim(),
    concept: formData.concept.trim(),
    avatar: formData.avatar.trim(),
    catId: formData.catId,
    assignedUserId: formData.assignedUserId,
    statut: formData.statut,
    publicDescription: formData.publicDescription,
    privateDescription: formData.privateDescription,
    technical: formData.technical,
    persoFields: serializePersoFields(formData.persoFields),
    widgets: serializeWidgets(formData.widgets),
  };
}
