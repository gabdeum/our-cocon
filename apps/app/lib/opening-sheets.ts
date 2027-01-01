/**
 * Pages a sheet that opens by itself never covers (specs 071 and 080): shared pages, sign-in,
 * joining, and allowing an AI assistant (/oauth/consent), where it hides the button they came for.
 */
const AWAY = ['r', 'e', 'g', 'l', 'oauth', 'join', 'auth', 'welcome'];

/** Whether a sheet may open by itself here, from the route's first segment. */
export const opensByItself = (first: string | undefined) => !AWAY.includes(first ?? '');
