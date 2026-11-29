import { requireAccess } from '../_lib/access.js';
export const onRequest = (ctx) => requireAccess(ctx);
