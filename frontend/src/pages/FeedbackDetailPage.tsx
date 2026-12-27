import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { feedbackApi } from '../api/feedback';
import { Feedback, FeedbackComment, FeedbackStatus } from '../types/feedback';
import { isUserAdmin } from '../utils/user';
import { sanitizeFeedbackHtml } from '../utils/feedback';
import { formatDate } from '../utils/date';
import { FeedbackCard } from '../components/FeedbackCard';
import { FeedbackHtmlContent } from '../components/FeedbackHtmlContent';
import { FeedbackAlert } from '../components/FeedbackAlert';
import { UserPseudoLink } from '../components/UserPseudoLink';
import { WysiwygEditor } from '../components/WysiwygEditor';

export const FeedbackDetailPage: React.FC = () => {
  const { feedbackId } = useParams();
  const id = Number(feedbackId);
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = isUserAdmin(user);

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [comments, setComments] = useState<FeedbackComment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [isStatusSaving, setIsStatusSaving] = useState(false);
  const [commentContent, setCommentContent] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id <= 0) {
      setError('Identifiant de feedback invalide');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [feedbackResponse, commentsResponse] = await Promise.all([
        feedbackApi.getFeedback(id),
        feedbackApi.getComments(id),
      ]);
      setFeedback(feedbackResponse.feedback);
      setComments(commentsResponse.comments || []);
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du chargement du feedback');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const vote = async () => {
    setIsVoting(true);
    setError(null);
    try {
      const response = await feedbackApi.voteFeedback(id);
      setFeedback((current) => current ? {
        ...current,
        votesCount: response.feedback.votesCount,
        hasVoted: response.feedback.hasVoted,
      } : response.feedback);
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du vote');
    } finally {
      setIsVoting(false);
    }
  };

  const changeStatus = async (_id: number, status: FeedbackStatus) => {
    setIsStatusSaving(true);
    setError(null);
    try {
      const response = await feedbackApi.updateFeedbackStatus(id, status);
      setFeedback((current) => current ? {
        ...current,
        status: response.feedback.status,
      } : response.feedback);
    } catch (err) {
      setError((err as Error).message || 'Erreur lors du changement de statut');
    } finally {
      setIsStatusSaving(false);
    }
  };

  const submitComment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!commentContent.trim()) {
      setCommentError('Le commentaire ne peut pas être vide');
      return;
    }

    setIsPostingComment(true);
    setCommentError(null);
    try {
      const response = await feedbackApi.createComment(id, sanitizeFeedbackHtml(commentContent));
      setComments((current) => [...current, response.comment]);
      setCommentContent('');
    } catch (err) {
      setCommentError((err as Error).message || 'Erreur lors de la publication du commentaire');
    } finally {
      setIsPostingComment(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-24" data-testid="feedback-detail-loading">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!feedback) {
    return (
      <div className="max-w-3xl mx-auto" data-testid="feedback-detail-error">
        <FeedbackAlert type="error" message={error || 'Feedback introuvable'} />
        <Link to="/feedback" className="inline-flex items-center gap-2 mt-5 text-sm font-semibold text-indigo-600">
          <ArrowLeft className="w-4 h-4" />
          Retour aux feedbacks
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto" data-testid="feedback-detail-page">
      <Link
        to="/feedback"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-indigo-600 mb-5"
      >
        <ArrowLeft className="w-4 h-4" />
        Retour aux feedbacks
      </Link>

      {error && <FeedbackAlert type="error" message={error} onClose={() => setError(null)} className="mb-5" />}

      <FeedbackCard
        detail
        feedback={feedback}
        isAdmin={isAdmin}
        isVoting={isVoting}
        isStatusSaving={isStatusSaving}
        onVote={vote}
        onStatusChange={changeStatus}
        onTagClick={(tagId) => navigate(`/feedback?tags=${tagId}`)}
      />

      <section className="mt-8" data-testid="feedback-comments">
        <div className="flex items-center gap-2 mb-4">
          <MessageSquare className="w-5 h-5 text-indigo-600" />
          <h2 className="text-xl font-bold text-slate-900" data-testid="feedback-comments-title">
            Commentaires ({comments.length})
          </h2>
        </div>

        {commentError && (
          <FeedbackAlert type="error" message={commentError} onClose={() => setCommentError(null)} className="mb-4" />
        )}

        <div className="space-y-4" data-testid="feedback-comments-list">
          {comments.map((comment) => (
            <article
              key={comment.id}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5"
              data-testid={`feedback-comment-${comment.id}`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mb-3">
                <UserPseudoLink
                  userId={comment.authorId}
                  username={comment.authorUsername}
                  profil={comment.authorProfil}
                  className="font-semibold"
                />
                <span>{formatDate(comment.createdAt)}</span>
              </div>
              <FeedbackHtmlContent html={comment.content} />
            </article>
          ))}
        </div>

        {comments.length === 0 && (
          <div
            className="bg-white rounded-2xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500"
            data-testid="feedback-comments-empty"
          >
            Aucun commentaire pour le moment. Lancez la discussion !
          </div>
        )}

        <form
          onSubmit={submitComment}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mt-5"
          data-testid="feedback-comment-form"
        >
          <h3 className="font-bold text-slate-900 mb-3">Ajouter un commentaire</h3>
          <WysiwygEditor
            value={commentContent}
            onChange={setCommentContent}
            sanitizeValue={sanitizeFeedbackHtml}
            enableForumBbcode={false}
            placeholder="Participez à la discussion..."
            minHeight="160px"
          />
          <div className="flex justify-end mt-4">
            <button
              type="submit"
              disabled={isPostingComment || !commentContent.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              data-testid="feedback-comment-submit"
            >
              {isPostingComment ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Publier le commentaire
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
