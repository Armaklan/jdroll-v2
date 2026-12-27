import React, { useMemo } from 'react';
import { sanitizeFeedbackHtml } from '../utils/feedback';

interface FeedbackHtmlContentProps {
  html: string;
  className?: string;
}

export const FeedbackHtmlContent: React.FC<FeedbackHtmlContentProps> = ({ html, className = '' }) => {
  const sanitized = useMemo(() => sanitizeFeedbackHtml(html), [html]);
  return (
    <div
      className={`wysiwyg-content text-sm text-slate-700 max-w-none break-words [&_a]:text-indigo-600 [&_a]:underline [&_img]:max-w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  );
};
