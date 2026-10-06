import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * Root HTML of the static web export (`export:web`). It runs only at export time, in Node, so no browser or
 * React Native code belongs here. Adds what Safari needs to "Add to Home Screen" the app as a standalone,
 * full-screen web app (ADR 0007 §5): web app manifest, touch icon and `apple-mobile-web-app-*` meta tags.
 * The manifest and icons are plain files in `apps/mobile/public/`, which Expo copies to the export root.
 */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="he" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        {/* viewport-fit=cover lets the standalone app use the whole screen; react-native-safe-area-context reads env(safe-area-inset-*) on web. */}
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <meta name="theme-color" content="#208AEF" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="ערבית מדוברת" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
