/** The message of a caught value. A catch clause holds `unknown`: an Error, but possibly a string or a plain object. */
export function errorMessage(e: unknown): string {
  if (typeof e === 'object' && e !== null && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
  return String(e);
}
