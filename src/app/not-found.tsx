import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="error-page">
      <h1>This thread leads nowhere.</h1>
      <Link href="/">Back to Threadline</Link>
    </main>
  );
}
