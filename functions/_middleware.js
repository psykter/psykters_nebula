// Canonical host: send www.psykter.net to psykter.net (301, path + query preserved).
// Runs only for paths listed in _routes.json; everything else is served as static assets.
export const onRequest = async (ctx) => {
  const url = new URL(ctx.request.url);
  if (url.hostname === 'www.psykter.net') {
    url.hostname = 'psykter.net';
    url.protocol = 'https:';
    url.port = '';
    return new Response(null, {
      status: 301,
      headers: { Location: url.toString(), 'Cache-Control': 'public, max-age=3600' },
    });
  }
  return ctx.next();
};
