import localFont from 'next/font/local';

/**
 * The face letters are written in. It has no italic, and only a few Greek
 * symbols, so Greek is left out whole rather than mixed within a word.
 */
export const letterFont = localFont({
  src: [
    { path: './fonts/AnthropicSerif-Text-Regular-Static.otf', weight: '400' },
    {
      path: './fonts/AnthropicSerif-Text-Bold-Static.otf',
      weight: '700',
    },
  ],
  variable: '--font-letter',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0000-00B4, U+00B6-036F, U+0400-1EFF, U+2000-2125, U+2127-FFFF',
    },
  ],
});
