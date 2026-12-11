import localFont from 'next/font/local';

import './collab.css';

import type { ReactNode } from 'react';

const helixa = localFont({
  src: '../MTH/Helixa-Bold.otf',
  weight: '700',
  variable: '--font-collab',
  display: 'swap',
});

export function CollabFrame({
  children,
  navigation,
}: {
  children: ReactNode;
  navigation?: ReactNode;
}) {
  return (
    <div className={`collab ${helixa.variable}`}>
      {navigation}
      <main>{children}</main>
    </div>
  );
}
