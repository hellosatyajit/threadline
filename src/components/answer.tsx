'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, ChevronDown, Copy, History } from 'lucide-react';
import { citationMarkdown, safeUrl } from '@/lib/evidence';
import { formatDate } from '@/lib/time';
import type { ChatMessage, Source } from '@/lib/types';

export function ThreadMark({ small = false }: { small?: boolean }) {
  return (
    <svg
      width={small ? 22 : 28}
      height={small ? 22 : 28}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 5v15a7 7 0 0 0 14 0V12a5 5 0 0 0-10 0v14"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Answer({
  message,
  onSource,
  timezone,
  streaming = false,
}: {
  message: ChatMessage;
  onSource: (source: Source) => void;
  timezone: string;
  streaming?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const visibleSources = showAll ? message.sources : message.sources.slice(0, 3);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <article className="answer" aria-label="Threadline answer">
      <div className="answer-label">
        <span>Threadline</span>
        <span className="answer-date">{formatDate(message.createdAt, timezone)}</span>
      </div>
      {message.sources.length > 0 && (
        <div className="source-section">
          <div className="section-label">Sources ({message.sources.length})</div>
          <div className="source-list">
            {visibleSources.map((source) => (
              <button
                className="source-row"
                key={source.citation}
                aria-label={`Inspect source ${source.citation}: ${source.title}`}
                onClick={() => onSource(source)}
              >
                <span className="source-number">{source.citation}</span>
                <span className="source-title">{source.title}</span>
                <span className="source-domain">
                  {new URL(source.url).hostname.replace('www.', '')}
                </span>
              </button>
            ))}
          </div>
          {message.sources.length > 3 && (
            <button className="text-button more-sources" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer sources' : `View all ${message.sources.length} sources`}
              <ChevronDown size={13} />
            </button>
          )}
        </div>
      )}
      <div className={`prose ${streaming ? 'is-streaming' : ''}`}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => {
              const citation = href?.match(/^#source-(\d+)$/);
              const source = citation
                ? message.sources.find((s) => s.citation === Number(citation[1]))
                : undefined;
              if (source)
                return (
                  <button
                    className="citation"
                    aria-label={`Source ${source.citation}: ${source.title}`}
                    onClick={() => onSource(source)}
                  >
                    {children}
                  </button>
                );
              const url = href ? safeUrl(href) : null;
              return url ? (
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ) : (
                <span>{children}</span>
              );
            },
          }}
        >
          {citationMarkdown(message.text, message.sources)}
        </ReactMarkdown>
      </div>
      {message.memory.length > 0 && (
        <details className="memory-panel">
          <summary>
            <History size={15} />
            <span>Earlier context</span>
            <span className="memory-count">{message.memory.length} messages</span>
            <ChevronDown size={14} />
          </summary>
          <div className="memory-items">
            {message.memory.map((item) => (
              <div className="memory-item" key={item.id}>
                <div>
                  <span>{item.role === 'user' ? 'You asked' : 'Threadline answered'}</span>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt, timezone)}</time>
                </div>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </details>
      )}
      {['interrupted', 'failed'].includes(message.status) && (
        <p className="inline-notice">
          {message.status === 'interrupted'
            ? 'This answer was interrupted. The text above may be incomplete.'
            : 'This answer did not finish. You can send the question again.'}
        </p>
      )}
      {!streaming && message.text && (
        <div className="answer-actions">
          <button
            className="copy-button"
            aria-label="Copy answer"
            title="Copy answer"
            onClick={copy}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          {copyError && <span role="status">Could not copy. Select the answer text instead.</span>}
        </div>
      )}
    </article>
  );
}
