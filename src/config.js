// Leaderboard connection (Supabase, free plan). See supabase/SETUP.md.
// Both values come from Supabase: the "Project URL" and the "publishable" key.
// The publishable key is meant to be public; it only lets the game call the leaderboard functions.
// Leave them empty and the game still works, just without the leaderboard.
export const BOARD_URL = 'https://cbiyorwpigommouxkyzr.supabase.co';
export const BOARD_KEY = 'sb_publishable_szUntELAfmiTvD_z47S1WA_jGp-gZrg';

// Sign-in buttons to show, in order: 'google', 'x', 'discord' ... (each must be switched on in
// Supabase > Authentication > Sign In / Providers first). Empty = no sign-in, typed names only.
export const SIGN_IN = ['x'];

// Tappable share links (Cloudflare Worker, free plan). See share-link/SETUP.md.
// The Worker's address, like 'https://caughtlooking-share.yourname.workers.dev'.
// Leave it empty and SHARE sends just the card picture (no link).
export const SHARE_LINK_URL = '';

// Daily email reminders (Supabase + Resend, free plan). See supabase/REMINDERS.md.
// Turn on (true) once Resend is set up; until then the reminder sheet offers only the calendar option.
export const EMAIL_REMINDERS = false;
