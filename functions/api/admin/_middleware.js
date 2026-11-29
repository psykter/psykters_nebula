import { requireAccess } from '../../_lib/access.js';
import { checkSameOrigin, error } from '../../_lib/http.js';

export const onRequest = (ctx) => {
  if (ctx.request.method !== 'GET' && ctx.request.method !== 'HEAD') {
    const csrf = checkSameOrigin(ctx.request);
    if (csrf) return error(403, csrf);
  }
  return requireAccess(ctx);
};
