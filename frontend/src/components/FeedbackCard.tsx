import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, Pencil, ThumbsUp } from 'lucide-react';
import { Feedback, FeedbackStatus } from '../types/feedback';
import {
  FEEDBACK_STATUS_LABELS,
  FEEDBACK_STATUS_OPTIONS,
  getFeedbackExcerpt,
  getFeedbackStatusBorderClass,
  getFeedbackStatusClass,
  getFeedbackTagClass,
} from '../utils/feedback';
import { formatDate } from '../utils/date';
import { FeedbackHtmlContent } from './FeedbackHtmlContent';
import { UserPseudoLink } from './UserPseudoLink';

interface FeedbackCardProps {
  feedback: Feedback;
  detail?: boolean;
  isAdmin: boolean;
  isVoting: boolean;
  isStatusSaving: boolean;
  onVote: (id: number) => void;
  onStatusChange: (id: number, status: FeedbackStatus) => void;
  onTagClick: (tagId: number) => void;
}

export const FeedbackCard: React.FC<FeedbackCardProps> = ({
  feedback,
  detail = false,
  isAdmin,
  isVoting,
  isStatusSaving,
  onVote,
  onStatusChange,
  onTagClick,
}) => {
  const TitleTag = detail ? 'h1' : 'h2';
  const excerpt = detail ? '' : getFeedbackExcerpt(feedback.description);

  return (
    <article
      className={`bg-white rounded-2xl border border-slate-200 border-l-4 ${getFeedbackStatusBorderClass(feedback.status)} shadow-sm p-5 sm:p-6`}
      data-testid={`feedback-item-${feedback.id}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <TitleTag className={`${detail ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl'} font-bold text-slate-900 break-words`}>
            {detail ? feedback.title : (
              <Link to={`/feedback/${feedback.id}`} className="hover:text-indigo-600 transition">
                {feedback.title}
              </Link>
            )}
          </TitleTag>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-slate-500">
            <span>
              Par{' '}
              <UserPseudoLink
                userId={feedback.authorId}
                username={feedback.authorUsername}
                profil={feedback.authorProfil}
                className="font-semibold"
              />
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatDate(feedback.createdAt)}
            </span>
          </div>
        </div>
        <span
          className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-bold ${getFeedbackStatusClass(feedback.status)}`}
          data-testid={`feedback-status-label-${feedback.id}`}
        >
          {FEEDBACK_STATUS_LABELS[feedback.status]}
        </span>
      </div>

      {detail ? (
        <FeedbackHtmlContent html={feedback.description} className="mt-5" />
      ) : (
        <div className="mt-4">
          <p
            className="text-sm text-slate-600 leading-relaxed line-clamp-3 whitespace-pre-line"
            data-testid={`feedback-excerpt-${feedback.id}`}
          >
            {excerpt}
          </p>
          <Link
            to={`/feedback/${feedback.id}`}
            className="inline-flex items-center mt-2 text-sm font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
            data-testid={`feedback-detail-${feedback.id}`}
          >
            Lire le détail et les commentaires
          </Link>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mt-4" aria-label="Tags du feedback">
        {feedback.tags.map((tag) => (
          <button
            key={tag.id}
            type="button"
            onClick={() => onTagClick(tag.id)}
            className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-medium transition cursor-pointer ${getFeedbackTagClass(tag.name, false, 'bg-slate-100 hover:bg-indigo-50 border-slate-200 hover:border-indigo-200 text-slate-600 hover:text-indigo-700')}`}
            title={`Filtrer par le tag ${tag.name}`}
          >
            {tag.name}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-100">
        <button
          type="button"
          onClick={() => onVote(feedback.id)}
          disabled={feedback.hasVoted || isVoting}
          aria-pressed={feedback.hasVoted}
          aria-label={feedback.hasVoted ? `Vous avez voté pour ${feedback.title}` : `Voter pour ${feedback.title}`}
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-sm font-semibold transition ${
            feedback.hasVoted
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 cursor-default'
              : 'bg-white text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 cursor-pointer'
          } disabled:opacity-60 disabled:cursor-not-allowed`}
          data-testid={`feedback-vote-${feedback.id}`}
        >
          <ThumbsUp className="w-4 h-4" />
          <span>{feedback.hasVoted ? 'Voté' : 'Voter'}</span>
          <span
            className="min-w-6 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs text-center"
            data-testid={`feedback-vote-count-${feedback.id}`}
          >
            {feedback.votesCount}
          </span>
        </button>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2" data-testid={`feedback-admin-actions-${feedback.id}`}>
            <label className="sr-only" htmlFor={`feedback-status-${feedback.id}`}>
              Statut de {feedback.title}
            </label>
            <select
              id={`feedback-status-${feedback.id}`}
              value={feedback.status}
              disabled={isStatusSaving}
              onChange={(event) => onStatusChange(feedback.id, event.target.value as FeedbackStatus)}
              className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-600 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              data-testid={`feedback-status-${feedback.id}`}
            >
              {FEEDBACK_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <Link
              to={`/feedback/${feedback.id}/edit`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              data-testid={`feedback-edit-${feedback.id}`}
            >
              <Pencil className="w-3.5 h-3.5" />
              Modifier
            </Link>
          </div>
        )}
      </div>
    </article>
  );
};
