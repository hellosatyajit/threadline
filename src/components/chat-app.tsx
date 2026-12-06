'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CircleHelp,
  Clock3,
  Globe2,
  History,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { Answer, ThreadMark } from './answer';
import { Dialog } from './dialog';
import { demoConversations, demoHistory, demoPrompts, recordedAnswer } from '@/lib/demo';
import {
  createConversation,
  ensureSession,
  listConversations,
  loadMessages,
} from '@/lib/client-store';
import { browserDb } from '@/lib/supabase/browser';
import { readEventStream } from '@/lib/stream';
import { formatDate } from '@/lib/time';
import type { ChatMessage, Conversation, Source } from '@/lib/types';

const footerPrompts = [
  'What did I ask you on 3 November?',
  'Has pricing changed for the CRMs we shortlisted on Monday?',
];

export function ChatApp({ demo }: { demo: boolean }) {
  const [conversations, setConversations] = useState<Conversation[]>(demo ? demoConversations : []);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!demo);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [modal, setModal] = useState<'setup' | 'about' | 'account' | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [email, setEmail] = useState('');
  const [accountMessage, setAccountMessage] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [timezone, setTimezone] = useState('UTC');
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const localChats = useRef<Record<string, ChatMessage[]>>({ ...demoHistory });
  const bottom = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const scrollBox = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const activeConversation = conversations.find((c) => c.id === activeId);

  useEffect(() => {
    setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    if (demo) return;
    let cancelled = false;
    async function initialize() {
      try {
        const user = await ensureSession();
        const list = await listConversations();
        if (cancelled) return;
        setSignedInEmail(user.email || null);
        setConversations(list);
        const id = new URLSearchParams(window.location.search).get('chat');
        if (id && list.some((c) => c.id === id)) {
          const saved = await loadMessages(id);
          if (!cancelled) {
            setActiveId(id);
            setMessages(saved);
          }
        }
        if (new URLSearchParams(window.location.search).has('auth_error'))
          setError(
            'The sign-in link expired or could not be verified. Request another from Account.',
          );
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not connect.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => {
      cancelled = true;
    };
  }, [demo]);

  useEffect(() => {
    if (nearBottom.current) bottom.current?.scrollIntoView({ behavior: 'instant', block: 'end' });
  }, [messages, status]);

  useEffect(() => {
    if (textarea.current) {
      textarea.current.style.height = 'auto';
      textarea.current.style.height = `${Math.min(textarea.current.scrollHeight, 160)}px`;
    }
  }, [input]);

  function newThread() {
    if (busy) return;
    setActiveId(null);
    setMessages([]);
    setError('');
    setInput('');
    setSidebarOpen(false);
    window.history.replaceState(null, '', '/');
    textarea.current?.focus();
  }

  async function openThread(id: string) {
    if (busy) return;
    setSidebarOpen(false);
    setError('');
    setLoading(true);
    try {
      const saved = demo ? localChats.current[id] || [] : await loadMessages(id);
      setActiveId(id);
      setMessages(saved);
      setInput('');
      nearBottom.current = true;
      if (!demo) window.history.replaceState(null, '', `/?chat=${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open conversation.');
    } finally {
      setLoading(false);
    }
  }

  async function deleteThread() {
    if (!deleteTarget) return;
    try {
      if (!demo) {
        const { error } = await browserDb()
          .from('conversations')
          .delete()
          .eq('id', deleteTarget.id);
        if (error) throw error;
      } else delete localChats.current[deleteTarget.id];
      setConversations((list) => list.filter((c) => c.id !== deleteTarget.id));
      if (activeId === deleteTarget.id) newThread();
      setDeleteTarget(null);
    } catch {
      setError('Could not delete this conversation. Please try again.');
      setDeleteTarget(null);
    }
  }

  async function send(text = input) {
    const trimmed = text.trim();
    if (!trimmed || busy || loading) return;
    if (trimmed.length > 8000) {
      setError('Please keep each message under 8,000 characters.');
      return;
    }
    setBusy(true);
    const submittedAt = performance.now();
    performance.clearMeasures('threadline.first-text');
    performance.clearMeasures('threadline.complete');
    setError('');
    setInput('');
    nearBottom.current = true;
    setStatus(demo ? 'Opening a recorded example…' : 'Connecting…');
    const controller = new AbortController();
    abortRef.current = controller;
    const messageId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    let id = activeId;
    let next: ChatMessage[] = [];
    const now = new Date().toISOString();
    next = [
      ...messages,
      {
        id: messageId,
        role: 'user',
        text: trimmed,
        createdAt: now,
        status: 'complete',
        sources: [],
        memory: [],
      },
      {
        id: assistantId,
        role: 'assistant',
        text: '',
        createdAt: now,
        status: 'pending',
        sources: [],
        memory: [],
      },
    ];
    setMessages(next);
    const updateAnswer = (update: Partial<ChatMessage>) => {
      next = next.map((m) => (m.id === assistantId ? { ...m, ...update } : m));
      setMessages(next);
    };
    try {
      if (!id) {
        const conversation = demo
          ? {
              id: crypto.randomUUID(),
              title: trimmed.slice(0, 100),
              createdAt: new Date().toISOString(),
            }
          : await createConversation(trimmed);
        id = conversation.id;
        setConversations((list) => [conversation, ...list]);
        setActiveId(id);
        if (!demo) window.history.replaceState(null, '', `/?chat=${id}`);
      }
      if (controller.signal.aborted) throw new DOMException('Stopped', 'AbortError');
      if (demo) {
        const recorded = recordedAnswer(trimmed);
        updateAnswer({ ...recorded, text: '', status: 'pending' });
        const chunks = recorded.text.match(/.{1,50}(?:\s|$)|.{1,50}/gs) || [recorded.text];
        let text = '';
        for (const chunk of chunks) {
          if (controller.signal.aborted) break;
          text += chunk;
          updateAnswer({ text });
          await new Promise((resolve) => setTimeout(resolve, 16));
        }
        updateAnswer({ status: controller.signal.aborted ? 'interrupted' : 'complete' });
        localChats.current[id] = next;
      } else {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: id,
            messageId,
            assistantId,
            text: trimmed,
            timezone,
          }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${response.status}).`);
        }
        if (!response.body) throw new Error('Streaming is unavailable. Please try again.');
        let answerText = '';
        let firstTextSeen = false;
        await readEventStream(response.body, (event) => {
          if (event.type === 'delta') {
            if (!firstTextSeen && event.text.trim()) {
              performance.measure('threadline.first-text', {
                start: submittedAt,
                end: performance.now(),
              });
              firstTextSeen = true;
            }
            answerText += event.text;
            updateAnswer({ text: answerText });
          }
          if (event.type === 'sources') updateAnswer({ sources: event.sources });
          if (event.type === 'memory') updateAnswer({ memory: event.items });
          if (event.type === 'status') setStatus(event.text);
          if (event.type === 'error') setError(event.text);
          if (event.type === 'done') {
            performance.measure('threadline.complete', {
              start: submittedAt,
              end: performance.now(),
            });
            updateAnswer({ status: event.status });
          }
        });
      }
    } catch (e) {
      const stopped = controller.signal.aborted;
      setMessages((current) =>
        current.map((m) =>
          m.id === assistantId ? { ...m, status: stopped ? 'interrupted' : 'failed' } : m,
        ),
      );
      if (!stopped)
        setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
      setStatus('');
      abortRef.current = null;
      textarea.current?.focus();
    }
  }

  async function emailSignIn(event: React.FormEvent) {
    event.preventDefault();
    setAccountBusy(true);
    setAccountMessage('');
    try {
      const db = browserDb();
      const { data } = await db.auth.getUser();
      // Upgrade a guest in place so their existing conversations retain the same owner.
      const result =
        data.user?.is_anonymous && !existingAccount
          ? await db.auth.updateUser(
              { email },
              { emailRedirectTo: `${window.location.origin}/auth/callback` },
            )
          : await db.auth.signInWithOtp({
              email,
              options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
            });
      if (result.error) throw result.error;
      setAccountMessage('Check your email for a secure sign-in link.');
    } catch {
      setAccountMessage(
        'Could not send a link. Check the email address and Supabase email settings.',
      );
    } finally {
      setAccountBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to conversation
      </a>
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}
        aria-label="Conversation navigation"
      >
        <button className="brand" onClick={newThread} disabled={busy}>
          <span className="brand-symbol">
            <ThreadMark />
          </span>
          <span>
            threadline<span className="brand-dot">.</span>
          </span>
        </button>
        <button className="new-thread" onClick={newThread} disabled={busy}>
          <Plus size={17} />
          New thread<span className="new-arrow">↗</span>
        </button>
        <label className="history-search">
          <Search size={15} />
          <input
            aria-label="Search conversation titles"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a conversation"
          />
        </label>
        <div className="sidebar-section-label">
          {demo ? 'EXAMPLE THREADS' : 'YOUR THREADS'}
          <span>{conversations.length}</span>
        </div>
        <nav className="conversation-list">
          {conversations
            .filter((c) => c.title.toLowerCase().includes(filter.toLowerCase()))
            .map((c) => (
              <div className={`conversation-row ${activeId === c.id ? 'active' : ''}`} key={c.id}>
                <button
                  className="conversation-button"
                  disabled={busy || loading}
                  onClick={() => void openThread(c.id)}
                  title={c.title}
                >
                  <MessageSquare size={15} />
                  <span>{c.title}</span>
                </button>
                <button
                  className="delete-button icon-button"
                  disabled={busy}
                  aria-label={`Delete ${c.title}`}
                  onClick={() => setDeleteTarget(c)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          {!conversations.length && (
            <p className="empty-history">Your questions will find a home here.</p>
          )}
          {filter &&
            !conversations.some((c) => c.title.toLowerCase().includes(filter.toLowerCase())) && (
              <p className="empty-history">No matching threads.</p>
            )}
        </nav>
        <div className="sidebar-note">
          <span className="note-icon">
            <History size={18} />
          </span>
          <p>
            A new question.
            <br />A little more context.
          </p>
          <span>Your earlier threads help the next answer start in the right place.</span>
        </div>
        <div className="sidebar-bottom">
          <button onClick={() => setModal('about')}>
            <CircleHelp size={16} />
            About Threadline
            <ArrowUpRight size={14} />
          </button>
          <button onClick={() => setModal(demo ? 'setup' : 'account')}>
            <span className="avatar">
              {signedInEmail ? signedInEmail[0].toUpperCase() : demo ? 'T' : 'G'}
            </span>
            <span>
              {demo ? 'Explore the demo' : signedInEmail || 'Guest workspace'}
              <small>
                {demo
                  ? 'No account needed'
                  : signedInEmail
                    ? 'Personal workspace'
                    : 'Saved in this browser session'}
              </small>
            </span>
            <Settings2 size={15} />
          </button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb">
              Workspace
              <ChevronRight size={12} />
              <span>{activeConversation?.title || 'New thread'}</span>
            </span>
          </div>
          <div className="topbar-actions">
            <span className="connection-badge">
              <span />
              {demo ? 'Recorded demo' : 'Web + memory'}
            </span>
            <button className="topbar-setup" onClick={() => setModal(demo ? 'setup' : 'account')}>
              {demo ? 'Setup' : 'Account'}
              <ArrowUpRight size={13} />
            </button>
          </div>
        </header>
        <main id="main" className={messages.length ? 'conversation-main' : 'home-main'}>
          <div
            className="scroll-area"
            ref={scrollBox}
            onScroll={() => {
              const el = scrollBox.current;
              if (el) nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 150;
            }}
          >
            {!messages.length ? (
              <section className="welcome">
                <div className="eyebrow">
                  <span className="tiny-line" /> A LITTLE CONTEXT GOES A LONG WAY
                </div>
                <h1>
                  Follow your curiosity.
                  <br />
                  <span>Keep the thread.</span>
                </h1>
                <p className="welcome-description">
                  Answers grounded in the web.
                  <br className="mobile-break" /> A conversation that remembers.
                </p>
              </section>
            ) : (
              <div className="messages" aria-label="Conversation messages">
                {messages.map((message) =>
                  message.role === 'user' ? (
                    <article className="user-message" key={message.id}>
                      <div className="user-message-label">YOU</div>
                      <h2>{message.text}</h2>
                    </article>
                  ) : (
                    <Answer
                      key={message.id}
                      message={message}
                      timezone={timezone}
                      onSource={setSource}
                      streaming={busy && message.id === messages.at(-1)?.id}
                    />
                  ),
                )}
                {!busy && demo && messages.at(-1)?.role === 'assistant' && (
                  <div className="follow-ups">
                    <span>KEEP EXPLORING</span>
                    {footerPrompts.map((prompt) => (
                      <button key={prompt} onClick={() => void send(prompt)}>
                        {prompt}
                        <ArrowUpRight size={14} />
                      </button>
                    ))}
                  </div>
                )}
                <div ref={bottom} />
              </div>
            )}
          </div>

          <div className={`composer-area ${messages.length ? 'composer-bottom' : 'composer-home'}`}>
            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                <button
                  className="icon-button"
                  onClick={() => setError('')}
                  aria-label="Dismiss error"
                >
                  <X size={15} />
                </button>
              </div>
            )}
            {(busy || loading) && (
              <div className="status-line" role="status">
                <span className="status-pulse" />
                {loading ? 'Opening your workspace…' : status || 'Writing an answer…'}
              </div>
            )}
            <form
              className="composer"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <textarea
                ref={textarea}
                aria-label="Your question"
                value={input}
                maxLength={8000}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  messages.length
                    ? 'Ask a follow-up, or take a new direction…'
                    : 'Ask anything, or pick up where you left off…'
                }
                rows={2}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <div className="composer-toolbar">
                <div className="composer-capabilities">
                  <span>
                    <Globe2 size={14} />
                    Web search
                  </span>
                  <span className="capability-divider" />
                  <span>
                    <History size={14} />
                    With context
                  </span>
                </div>
                {busy ? (
                  <button
                    className="send-button stop-button"
                    type="button"
                    aria-label="Stop answer"
                    onClick={() => abortRef.current?.abort()}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    className="send-button"
                    type="submit"
                    aria-label="Send message"
                    disabled={!input.trim() || loading}
                  >
                    <ArrowUp size={20} />
                  </button>
                )}
              </div>
            </form>
            {!messages.length && (
              <div className="prompt-grid">
                {demoPrompts.map((prompt, i) => (
                  <button
                    className="prompt-card"
                    key={prompt.label}
                    disabled={busy || loading}
                    onClick={() => void send(prompt.text)}
                  >
                    <span className={`prompt-icon prompt-icon-${i}`}>
                      {i === 0 ? (
                        <Sparkles size={17} />
                      ) : i === 1 ? (
                        <History size={17} />
                      ) : (
                        <Clock3 size={17} />
                      )}
                    </span>
                    <span>
                      <strong>{prompt.label}</strong>
                      <span>
                        {i === 0
                          ? 'Make room for a new idea'
                          : i === 1
                            ? 'Find your way back'
                            : 'A fresh look at an old question'}
                      </span>
                    </span>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </div>
            )}
            <div className="composer-footnote">
              {demo ? (
                <>
                  <span className="demo-dot" />
                  Synthetic history. Recorded answers. No live API calls.
                  <button onClick={() => setModal('setup')}>
                    Connect your APIs
                    <ArrowUpRight size={11} />
                  </button>
                </>
              ) : (
                <>
                  <ShieldCheck size={12} />
                  Only your conversations. Sources you can inspect.
                </>
              )}
            </div>
          </div>
          {!messages.length && (
            <div className="home-bottom">
              <span>
                <BookOpen size={13} />
                Made for questions worth coming back to.
              </span>
              <button onClick={() => setModal('about')}>
                How it works
                <ArrowUpRight size={12} />
              </button>
            </div>
          )}
        </main>
      </div>

      {source && (
        <Dialog title="Behind the citation" close={() => setSource(null)} wide>
          <div className="source-detail">
            <div className="source-detail-label">SOURCE {source.citation}</div>
            <h3>{source.title}</h3>
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {new URL(source.url).hostname}
              <ArrowUpRight size={15} />
            </a>
            <dl>
              <div>
                <dt>Retrieved</dt>
                <dd>{new Date(source.retrievedAt).toLocaleString('en', { timeZone: timezone })}</dd>
              </div>
              <div>
                <dt>Published</dt>
                <dd>
                  {source.publishedAt ? formatDate(source.publishedAt, timezone) : 'Not provided'}
                </dd>
              </div>
              <div>
                <dt>Crawled</dt>
                <dd>
                  {source.crawledAt ? formatDate(source.crawledAt, timezone) : 'Not verified'}
                </dd>
              </div>
            </dl>
            <p className="detail-note">
              Retrieval time tells you when we received this evidence. It does not establish when
              the page changed.
            </p>
            <h4>Saved passage</h4>
            <pre>{source.excerpt}</pre>
          </div>
        </Dialog>
      )}
      {modal === 'setup' && (
        <Dialog title="Make it your workspace" close={() => setModal(null)}>
          <div className="setup-content">
            <span className="setup-icon">
              <ThreadMark />
            </span>
            <p>
              The demo uses recorded, synthetic examples. Live mode connects Vercel AI Gateway, Exa
              search, and Supabase history.
            </p>
            <ol>
              <li>
                Copy <code>.env.example</code> to <code>.env.local</code> in the project.
              </li>
              <li>
                Add your Exa key, Supabase URL, and publishable key. For local model access, use a
                gateway key or Vercel OIDC token.
              </li>
              <li>Apply the SQL migration and enable anonymous sign-ins in Supabase.</li>
              <li>
                Restart with <code>npm run dev</code>.
              </li>
            </ol>
            <p className="detail-note">
              Full instructions are in README.md. Never paste API keys into a chat message. On
              Vercel, add the same values in the project’s environment settings and redeploy.
            </p>
            <button className="primary-button" onClick={() => setModal(null)}>
              Keep exploring the demo
              <ArrowUpRight size={15} />
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'about' && (
        <Dialog title="Good answers have a thread." close={() => setModal(null)}>
          <div className="about-content">
            <p>
              Threadline brings fresh web evidence and your original conversations into the same
              answer.
            </p>
            <div>
              <Globe2 size={20} />
              <section>
                <h3>Grounded in sources</h3>
                <p>Open a citation to read the saved passage and see when it was retrieved.</p>
              </section>
            </div>
            <div>
              <History size={20} />
              <section>
                <h3>Memory, with dates</h3>
                <p>
                  Earlier messages keep their original timestamps. A changed decision doesn’t
                  rewrite the past.
                </p>
              </section>
            </div>
            <div>
              <ShieldCheck size={20} />
              <section>
                <h3>Honest about the gaps</h3>
                <p>
                  No saved baseline? A source that doesn’t support a claim? The answer should say
                  so.
                </p>
              </section>
            </div>
            <p className="detail-note">
              Built with Next.js, Exa, and Supabase. In live mode, relevant conversation context is
              sent to your configured model provider; public search queries go to Exa. Stored
              sources and messages belong to your account.
            </p>
          </div>
        </Dialog>
      )}
      {modal === 'account' && (
        <Dialog title="Your workspace" close={() => setModal(null)}>
          <div className="account-content">
            <p>
              {signedInEmail
                ? `Signed in as ${signedInEmail}.`
                : 'You’re using a guest session. To return from another browser, link an email address before signing out or clearing browser data.'}
            </p>
            {!signedInEmail && (
              <form onSubmit={(event) => void emailSignIn(event)}>
                <label htmlFor="email">Email address</label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
                <button className="primary-button" disabled={accountBusy}>
                  {accountBusy ? 'Sending…' : 'Send a sign-in link'}
                  <ArrowUpRight size={15} />
                </button>
              </form>
            )}
            {!signedInEmail && (
              <>
                <button
                  className="text-button account-toggle"
                  onClick={() => {
                    setExistingAccount(!existingAccount);
                    setAccountMessage('');
                  }}
                >
                  {existingAccount
                    ? 'Link this guest workspace instead'
                    : 'Already have an account? Sign in'}
                </button>
                {existingAccount && (
                  <p className="detail-note">
                    Signing into an existing account will not transfer this guest workspace’s
                    conversations.
                  </p>
                )}
              </>
            )}
            {signedInEmail && (
              <button
                className="secondary-button"
                onClick={async () => {
                  const { error } = await browserDb().auth.signOut();
                  if (error) setAccountMessage('Could not sign out. Please try again.');
                  else window.location.assign('/');
                }}
              >
                Sign out
              </button>
            )}
            {accountMessage && <p role="status">{accountMessage}</p>}
            <p className="detail-note">
              Guest access stays with this browser’s authentication session. Delete a conversation
              from the sidebar to remove its messages and evidence.
            </p>
          </div>
        </Dialog>
      )}
      {deleteTarget && (
        <Dialog title="Delete this thread?" close={() => setDeleteTarget(null)}>
          <p className="delete-copy">
            “{deleteTarget.title}” and its saved messages and sources will be permanently removed.
          </p>
          <div className="dialog-actions">
            <button className="secondary-button" onClick={() => setDeleteTarget(null)}>
              Keep thread
            </button>
            <button className="danger-button" onClick={() => void deleteThread()}>
              Delete thread
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
