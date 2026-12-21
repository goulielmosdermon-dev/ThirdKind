import { NextResponse } from 'next/server';

import { accessToken, brands, cookieName } from './app/2000/brands';

import type { NextRequest } from 'next/server';

/**
 * Gates each brand edition of the 2000 deck.
 *
 * The deck goes out as a private link, so an edition is unreadable until its
 * password has been entered. Unauthorised requests are rewritten — not
 * redirected — to the gate, so the URL the brand was given stays in the bar.
 */
export async function proxy(request: NextRequest) {
  // The CRM lives at /CRM; people type it in lower case.
  if (/^\/crm(\/|$)/.test(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = url.pathname.replace(/^\/crm/, '/CRM');
    return NextResponse.redirect(url);
  }

  const slug = request.nextUrl.pathname.split('/')[1] ?? '';
  const brand = brands[slug];
  if (!brand) return NextResponse.next();

  const cookie = request.cookies.get(cookieName(brand.slug))?.value;
  if (cookie && cookie === (await accessToken(brand)))
    return NextResponse.next();

  const gate = request.nextUrl.clone();
  gate.pathname = '/deck-gate';
  gate.search = `?deck=${brand.slug}`;

  return NextResponse.rewrite(gate);
}

export const config = {
  matcher: [
    '/crm/:path*',
    '/crm',
    '/ZARA2000/:path*',
    '/ZARA2000',
    '/BV2000/:path*',
    '/BV2000',
    '/ePay/:path*',
    '/ePay',
    '/Ford/:path*',
    '/Ford',
    '/mindthehack/:path*',
    '/mindthehack',
  ],
};
