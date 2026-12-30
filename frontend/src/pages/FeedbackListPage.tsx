import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive, Lightbulb, Loader2, Plus, Search, Settings2, Tags } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { feedbackApi } from '../api/feedback';
import { Feedback, FeedbackSort, FeedbackStatus, FeedbackTag } from '../types/feedback';
import { isUserAdmin } from '../utils/user';
import { getFeedbackTagClass } from '../utils/feedback';
import { FeedbackCard } from '../components/FeedbackCard';
import { FeedbackAlert } from '../components/FeedbackAlert';

function parseTagIds(value: string): number[] {
  if (!value) return [];
  return [...new Set(value.split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0))];
}

export const FeedbackListPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = isUserAdmin(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') || '';
  const tagsParam = searchParams.get('tags') || '';
  const sort: FeedbackSort = searchParams.get('sort') === 'votes' ? 'votes' : 'recent';
  const includeClosed = searchParams.get('includeClosed') === 'true';
  const tagIds = useMemo(() => parseTagIds(tagsParam), [tagsParam]);
  const filtersRef = useRef({ search, tagIds, sort, includeClosed });
  filtersRef.current = { search, tagIds, sort, includeClosed };

  const [searchInput, setSearchInput] = useState(search);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [tags, setTags] = useState<FeedbackTag[]>([]);
  const [isTagsLoading, setIsTagsLoading] = useState(true);
  const [tagsLoaded, setTagsLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [votingId, setVotingId] = useState<number | null>(null);
  const [statusSavingId, setStatusSavingId] = useState<number | null>(null);
  const requestSequence = useRef(0);
  const tagsRequestSequence = useRef(0);

  const [isQuickManagerOpen, setIsQuickManagerOpen] = useState(false);
  const [quickTagIds, setQuickTagIds] = useState<number[]>([]);
  const [isQuickSaving, setIsQuickSaving] = useState(false);

  useEffect(() => setSearchInput(search), [search]);

  const loadFeedbacks = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const currentFilters = filtersRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const response = await feedbackApi.getFeedbacks(currentFilters);
      if (sequence === requestSequence.current) {
        setFeedbacks(response.feedbacks || []);
      }
    } catch (err) {
      if (sequence === requestSequence.current) {
        setError((err as Error).message || 'Erreur lors du chargement des feedbacks');
      }
    } finally {
      if (sequence === requestSequence.current) setIsLoading(false);
    }
  }, []);

  const loadTags = useCallback(async () => {
    const sequence = ++tagsRequestSequence.current;
    setIsTagsLoading(true);
    setTagsLoaded(false);
    try {
      const response = await feedbackApi.getTags();
      if (sequence === tagsRequestSequence.current) {
        setTags(response.tags || []);
        setTagsLoaded(true);
      }
    } catch (err) {
      if (sequence === tagsRequestSequence.current) {
        setError((err as Error).message || 'Erreur lors du chargement des tags');
      }
    } finally {
      if (sequence === tagsRequestSequence.current) setIsTagsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFeedbacks();
  }, [loadFeedbacks, search, sort, tagIds, includeClosed]);

  useEffect(() => {
    loadTags();
  }, [loadTags]);

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (searchInput.trim()) next.set('search', searchInput.trim());
    else next.delete('search');
    setSearchParams(next);
  };

  const toggleTag = (tagId: number) => {
    const next = new URLSearchParams(searchParams);
    const selected = new Set(tagIds);
    if (selected.has(tagId)) selected.delete(tagId);
    else selected.add(tagId);
    if (selected.size > 0) next.set('tags', [...selected].join(','));
    else next.delete('tags');
    setSearchParams(next);
  };

  const changeSort = (value: FeedbackSort) => {
    const next = new URLSearchParams(searchParams);
    next.set('sort', value);
    setSearchParams(next);
  };

  const toggleClosed = () => {
    const next = new URLSearchParams(searchParams);
    if (includeClosed) next.delete('includeClosed');
    else next.set('includeClosed', 'true');
    setSearchParams(next);
  };

  const vote = async (id: number) => {
    setVotingId(id);
    setError(null);
    try {
      await feedbackApi.voteFeedback(id);
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du vote');
    } finally {
      setVotingId(null);
    }
  };

  const changeStatus = async (id: number, status: FeedbackStatus) => {
    setStatusSavingId(id);
    setError(null);
    try {
      await feedbackApi.updateFeedbackStatus(id, status);
      await loadFeedbacks();
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du changement de statut');
    } finally {
      setStatusSavingId(null);
    }
  };

  const openQuickManager = () => {
    if (isTagsLoading || !tagsLoaded) return;
    setQuickTagIds(tags.filter((tag) => tag.isQuickAccess).map((tag) => tag.id));
    setIsQuickManagerOpen(true);
  };

  const saveQuickTags = async () => {
    const sequence = ++tagsRequestSequence.current;
    setIsQuickSaving(true);
    setError(null);
    try {
      const response = await feedbackApi.updateQuickTags(quickTagIds);
      if (sequence === tagsRequestSequence.current) {
        setTags(response.tags || []);
        setTagsLoaded(true);
        setIsQuickManagerOpen(false);
      }
    } catch (err) {
      if (sequence === tagsRequestSequence.current) {
        setError((err as Error).message || 'Erreur lors de l’enregistrement des tags rapides');
      }
    } finally {
      setIsQuickSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto" data-testid="feedback-page">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
            <Lightbulb className="w-6 h-6 text-indigo-600" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Feedback</h1>
            <p className="text-sm text-slate-500 mt-1">Idées, bugs et demandes de la communauté</p>
          </div>
        </div>
        <Link
          to="/feedback/new"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition"
          data-testid="new-feedback-button"
        >
          <Plus className="w-4 h-4" />
          Nouveau feedback
        </Link>
      </div>

      {error && <FeedbackAlert type="error" message={error} onClose={() => setError(null)} className="mb-5" />}

      {isAdmin && (
        <div className="mb-5">
          {!isQuickManagerOpen ? (
            <button
              type="button"
              onClick={openQuickManager}
              disabled={isTagsLoading || !tagsLoaded}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-100 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              data-testid="feedback-quick-tags-manager-toggle"
            >
              <Settings2 className="w-4 h-4" />
              {isTagsLoading ? 'Chargement des tags...' : 'Gérer les tags en accès rapide'}
            </button>
          ) : (
            <section className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-5" data-testid="feedback-quick-tags-manager">
              <div className="flex items-center gap-2 mb-3">
                <Tags className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900">Tags proposés en accès rapide</h2>
              </div>
              <p className="text-xs text-slate-500 mb-4">Cochez les tags à afficher dans le formulaire de création et de modification.</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {tags.map((tag) => (
                  <label key={tag.id} className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={quickTagIds.includes(tag.id)}
                      onChange={() => {
                        setQuickTagIds((current) => current.includes(tag.id)
                          ? current.filter((id) => id !== tag.id)
                          : [...current, tag.id]);
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{tag.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setIsQuickManagerOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={saveQuickTags}
                  disabled={isQuickSaving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  data-testid="feedback-quick-tags-save"
                >
                  {isQuickSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  Enregistrer
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 mb-5">
        <div className="flex flex-col lg:flex-row gap-3">
          <form onSubmit={submitSearch} className="flex flex-1 gap-2" role="search">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Rechercher par mots-clés ou par tag..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                data-testid="feedback-search-input"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold transition cursor-pointer"
              data-testid="feedback-search-submit"
            >
              Rechercher
            </button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="feedback-sort" className="text-sm font-medium text-slate-500">Trier par</label>
            <select
              id="feedback-sort"
              value={sort}
              onChange={(event) => changeSort(event.target.value as FeedbackSort)}
              className="px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              data-testid="feedback-sort"
            >
              <option value="recent">Plus récents</option>
              <option value="votes">Nombre de votes</option>
            </select>
            <button
              type="button"
              onClick={toggleClosed}
              aria-pressed={includeClosed}
              className={`inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                includeClosed
                  ? 'bg-slate-800 text-white border-slate-800 hover:bg-slate-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
              }`}
              data-testid="feedback-toggle-closed"
            >
              <Archive className="w-4 h-4" />
              {includeClosed ? 'Masquer les clôturés' : 'Voir les clôturés'}
            </button>
          </div>
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-100" data-testid="feedback-tag-filters">
            <span className="text-xs font-semibold text-slate-500 mr-1">Tags :</span>
            {tags.map((tag) => {
              const selected = tagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  aria-pressed={selected}
                  className={`px-2.5 py-1 rounded-full border text-xs font-medium transition cursor-pointer ${getFeedbackTagClass(tag.name, selected, 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700')}`}
                >
                  {tag.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isLoading && feedbacks.length === 0 ? (
        <div className="flex justify-center py-20" data-testid="feedback-list-loading">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-3 text-xs text-slate-500">
            <span>{feedbacks.length} feedback{feedbacks.length > 1 ? 's' : ''}</span>
            {isLoading && <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />}
          </div>
          <div className="space-y-4" data-testid="feedback-list">
            {feedbacks.map((feedback) => (
              <FeedbackCard
                key={feedback.id}
                feedback={feedback}
                isAdmin={isAdmin}
                isVoting={votingId === feedback.id}
                isStatusSaving={statusSavingId === feedback.id}
                onVote={vote}
                onStatusChange={changeStatus}
                onTagClick={toggleTag}
              />
            ))}
          </div>
          {!isLoading && feedbacks.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 py-16 text-center" data-testid="feedback-empty">
              <Lightbulb className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h2 className="font-bold text-slate-700">Aucun feedback trouvé</h2>
              <p className="text-sm text-slate-500 mt-2">Modifiez votre recherche ou créez le premier feedback.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
};
