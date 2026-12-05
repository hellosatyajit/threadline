'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="error-page">
      <h1>Let’s pick that up again.</h1>
      <p>Something interrupted the page. Your saved conversations are still in your account.</p>
      <button onClick={reset}>Try again</button>
    </main>
  );
}
