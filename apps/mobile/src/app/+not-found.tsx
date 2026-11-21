import { NotFound } from '@/features/errors/NotFound';

/** Any address with no route (a mistyped or stale link): a Hebrew page with a way back, not Expo's "Unmatched Route". */
export default function NotFoundRoute() {
  return <NotFound />;
}
