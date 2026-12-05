import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Threadline — Search the web. Keep the thread.',
  description:
    'A research companion that remembers your conversations, checks what changed, and shows its sources.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
