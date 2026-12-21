import localFont from 'next/font/local';

import '../Collab/collab.css';
import './dyania.css';

import type { Metadata } from 'next';
import type { ReactNode } from 'react';

const averta = localFont({
  src: './Averta-Regular.otf',
  weight: '400',
  variable: '--font-collab',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Dyania, ThirdKind',
  description: 'A film concept by ThirdKind for Dyania Health.',
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className={`collab dyania ${averta.variable}`}>
      <main>{children}</main>
    </div>
  );
}
