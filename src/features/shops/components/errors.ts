import { t } from '@/i18n';

import { errorKey, type FieldError } from '../logic/common';

/** Text of a 2A rule / validation error (`listings:errors.<code>`), or null. */
export function errText(e: FieldError | undefined | null): string | null {
  if (!e) return null;
  return t(errorKey(e.code) as never, (e.params ?? {}) as never) as unknown as string;
}
