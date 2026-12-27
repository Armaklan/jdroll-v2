import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, Save, Tag, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { feedbackApi } from '../api/feedback';
import { FeedbackTag } from '../types/feedback';
import { isUserAdmin } from '../utils/user';
import { normalizeFeedbackTagName, sanitizeFeedbackHtml } from '../utils/feedback';
import { WysiwygEditor } from '../components/WysiwygEditor';
import { FeedbackAlert } from '../components/FeedbackAlert';

interface FeedbackFormPageProps {
  mode: 'create' | 'edit';
}

export const FeedbackFormPage: React.FC<FeedbackFormPageProps> = ({ mode }) => {
  const { feedbackId } = useParams();
  const id = Number(feedbackId);
  const navigate = useNavigate();
  const { user, isLoading: isAuthLoading } = useAuth();
  const isAdmin = isUserAdmin(user);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [allTags, setAllTags] = useState<FeedbackTag[]>([]);
  const [isLoading, setIsLoading] = useState(mode === 'edit');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    if (mode === 'edit') setIsLoading(true);
    try {
      const tagsResponse = await feedbackApi.getTags();
      setAllTags(tagsResponse.tags || []);
      if (mode === 'edit') {
        if (!Number.isInteger(id) || id <= 0) throw new Error('Identifiant de feedback invalide');
        const response = await feedbackApi.getFeedback(id);
        setTitle(response.feedback.title);
        setDescription(sanitizeFeedbackHtml(response.feedback.description));
        setTags(response.feedback.tags.map((tag) => tag.name));
      }
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du chargement du feedback');
    } finally {
      setIsLoading(false);
    }
  }, [id, mode]);

  useEffect(() => {
    load();
  }, [load]);

  const quickTags = useMemo(() => allTags.filter((tag) => tag.isQuickAccess), [allTags]);

  const addTag = (rawName: string) => {
    const name = normalizeFeedbackTagName(rawName);
    setTagInput('');
    if (!name) return;
    if (name.length > 50) {
      setError('Un tag ne peut pas dépasser 50 caractères');
      return;
    }
    if (tags.some((tag) => tag.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'))) {
      return;
    }
    if (tags.length >= 10) {
      setError('Un feedback ne peut pas avoir plus de 10 tags');
      return;
    }
    setError(null);
    setTags((current) => [...current, name]);
  };

  const removeTag = (name: string) => {
    setTags((current) => current.filter((tag) => tag !== name));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !description.trim() || tags.length === 0) {
      setError('Le titre, la description et au moins un tag sont obligatoires');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const input = { title: title.trim(), description: sanitizeFeedbackHtml(description), tags };
      if (mode === 'create') {
        await feedbackApi.createFeedback(input);
      } else {
        await feedbackApi.updateFeedback(id, input);
      }
      navigate('/feedback');
    } catch (err) {
      setError((err as Error).message || 'Erreur lors de l’enregistrement du feedback');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isAuthLoading && mode === 'edit' && !isAdmin) {
    return <Navigate to="/feedback" replace />;
  }

  if (isAuthLoading || isLoading) {
    return (
      <div className="flex justify-center py-24" data-testid="feedback-form-loading">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto" data-testid="feedback-form-page">
      <Link
        to="/feedback"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-indigo-600 mb-5"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour aux feedbacks
      </Link>

      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
          {mode === 'create' ? 'Nouveau feedback' : 'Modifier le feedback'}
        </h1>
        <p className="text-sm text-slate-500 mt-2">
          {mode === 'create'
            ? 'Partagez une idée ou signalez un problème à la communauté.'
            : 'Modérez le titre, la description riche et les tags de ce feedback.'}
        </p>
      </div>

      {error && <FeedbackAlert type="error" message={error} onClose={() => setError(null)} className="mb-5" />}

      <form onSubmit={submit} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-6" data-testid="feedback-form">
        <div>
          <label htmlFor="feedback-title" className="block text-sm font-semibold text-slate-700 mb-2">
            Titre <span className="text-red-500">*</span>
          </label>
          <input
            id="feedback-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={500}
            required
            placeholder="Résumez votre demande en une phrase"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
            data-testid="feedback-title-input"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            Description <span className="text-red-500">*</span>
          </label>
          <WysiwygEditor
            value={description}
            onChange={setDescription}
            sanitizeValue={sanitizeFeedbackHtml}
            enableForumBbcode={false}
            placeholder="Décrivez votre feedback avec toute la mise en forme nécessaire..."
            minHeight="240px"
          />
          <p className="text-xs text-slate-400 mt-2">
            HTML riche accepté. Les scripts, attributs dangereux et URL non sûres sont automatiquement supprimés.
          </p>
        </div>

        <div>
          <label htmlFor="feedback-tag-input" className="block text-sm font-semibold text-slate-700 mb-2">
            Tags <span className="text-red-500">*</span>
          </label>
          <div className="flex gap-2">
            <input
              id="feedback-tag-input"
              type="text"
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addTag(tagInput);
                }
              }}
              maxLength={50}
              list="feedback-tag-suggestions"
              placeholder="Nom d’un tag"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
              data-testid="feedback-tag-input"
            />
            <datalist id="feedback-tag-suggestions">
              {allTags.map((tag) => <option key={tag.id} value={tag.name} />)}
            </datalist>
            <button
              type="button"
              onClick={() => addTag(tagInput)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-sm font-semibold text-slate-700 transition cursor-pointer"
              data-testid="feedback-add-tag-button"
            >
              <Plus className="w-4 h-4" />
              Ajouter
            </button>
          </div>

          {quickTags.length > 0 && (
            <div className="mt-3">
              <span className="text-xs font-medium text-slate-500">Accès rapide :</span>
              <div className="flex flex-wrap gap-2 mt-2" data-testid="feedback-quick-tags">
                {quickTags.map((tag) => {
                  const selected = tags.some((name) => name.toLocaleLowerCase('fr') === tag.name.toLocaleLowerCase('fr'));
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => addTag(tag.name)}
                      aria-pressed={selected}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer ${
                        selected
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      }`}
                      data-testid={`feedback-quick-tag-${tag.id}`}
                    >
                      <Tag className="w-3 h-3" />
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 mt-3 min-h-8" data-testid="feedback-selected-tags">
            {tags.map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700">
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Retirer le tag ${tag}`}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
          <Link
            to="/feedback"
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            Annuler
          </Link>
          <button
            type="submit"
            disabled={isSaving || !title.trim() || !description.trim() || tags.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            data-testid="feedback-submit-button"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {mode === 'create' ? 'Publier le feedback' : 'Enregistrer les modifications'}
          </button>
        </div>
      </form>
    </div>
  );
};
