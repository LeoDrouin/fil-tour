import React, { type PropsWithChildren } from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

/**
 * The page around Fil on the web (computers and phone browsers). Runs only
 * when the HTML is produced (Node), never in the browser.
 *
 * - Installable app: manifest, icons, theme color; the service worker
 *   (public/sw.js) lets the installed app open offline. It is registered only
 *   in the production build: during development it would serve stale code.
 * - A phone's keyboard shrinks the page (Android's browsers, androidKeyboard),
 *   instead of sliding it up under the keys; Safari on iPhone: src/ui/webKeyboard.ts.
 * - Phones: a finger held on something Fil reacts to (a message, a person) opens
 *   Fil's menu only: no text selection and no "Copy / Look Up" bubble (on iPhone
 *   the selection also cancelled Fil's long press). Fields stay selectable.
 * - Look: Fil's dark background from the first frame, dark thin scrollbars,
 *   a visible focus ring for keyboard users only, Fil-colored text selection.
 */
const PROD = process.env.NODE_ENV === 'production';

const css = `
html, body { background-color: #0B0A0F; color-scheme: dark; }
body { overscroll-behavior: none; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
::selection { background: rgba(183,148,255,0.35); color: #F4F1F8; }
* { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,0.16) transparent; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 10px; border: 2px solid #0B0A0F; }
::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.24); }
:focus { outline: none; }
:focus-visible { outline: 2px solid #B794FF; outline-offset: 2px; border-radius: 12px; }
input:focus-visible, textarea:focus-visible { outline: none; }
input, textarea { caret-color: #B794FF; }
@media (hover: none) and (pointer: coarse) {
  [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="radio"], [tabindex="0"], [aria-modal="true"] {
    -webkit-user-select: none; user-select: none; -webkit-touch-callout: none;
  }
  input, textarea { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }
}
input::placeholder, textarea::placeholder { color: #7F788B; }
`;

/**
 * Android's browsers: the keyboard shrinks the page instead of sliding it up under the keys.
 * Added on Android only: Safari doesn't know the setting and reports it as an error on
 * every page (its keyboard is handled by src/ui/webKeyboard.ts).
 */
const androidKeyboard = `
if (/Android/i.test(navigator.userAgent)) {
  var vp = document.querySelector('meta[name="viewport"]');
  if (vp) vp.setAttribute('content', vp.getAttribute('content') + ', interactive-widget=resizes-content');
}
`;

const registerWorker = `
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
}
`;

export default function Root({ children }: PropsWithChildren): React.ReactElement {
  return (
    <html lang="fr">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <script dangerouslySetInnerHTML={{ __html: androidKeyboard }} />
        <meta name="theme-color" content="#0B0A0F" />
        <meta name="color-scheme" content="dark" />
        <meta name="description" content="Fil lit entre les lignes de tes conversations et t’aide à répondre, proposer un date et y aller serein." />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Fil" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <title>Fil</title>
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: css }} />
        {PROD ? <script dangerouslySetInnerHTML={{ __html: registerWorker }} /> : null}
      </head>
      <body>{children}</body>
    </html>
  );
}
