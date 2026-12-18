/** Gaya dasar kontrol formulir (Input, Textarea, Select). text-base mencegah zoom iOS. */
export const fieldBase =
  'block w-full rounded-md border border-border bg-surface px-3 text-base text-text placeholder:text-subtle ' +
  'transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 ' +
  'disabled:cursor-not-allowed disabled:bg-bg disabled:opacity-60 ' +
  'aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/20'
