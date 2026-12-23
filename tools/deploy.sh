#!/bin/bash
# Builds the upload copy and publishes it to Cloudflare at https://passmatric.com
# Run from the project folder:  bash tools/deploy.sh
# The first time on a new computer, sign in with:  npx wrangler@4 login
set -e
cd "$(dirname "$0")/.."
bash tools/make-release.sh
SITE="$(cd ../passmatric-site && pwd)"
find "$SITE" -name ".DS_Store" -delete
WORK="$(mktemp -d)"   # keep Cloudflare's working files out of the project
# Small front door: send www.passmatric.com and http:// to https://passmatric.com,
# then serve the site files.
cat > "$WORK/index.js" <<'JS'
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== 'passmatric.com' || url.protocol !== 'https:') {
      url.hostname = 'passmatric.com';
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    return env.ASSETS.fetch(request);
  },
};
JS
cat > "$WORK/wrangler.json" <<JSON
{
  "name": "passmatric",
  "main": "index.js",
  "compatibility_date": "2026-12-01",
  "assets": { "directory": "$SITE", "binding": "ASSETS", "run_worker_first": true },
  "routes": [
    { "pattern": "passmatric.com", "custom_domain": true },
    { "pattern": "www.passmatric.com", "custom_domain": true }
  ],
  "workers_dev": false,
  "preview_urls": false
}
JSON
cd "$WORK"
npx -y wrangler@4 deploy
rm -rf "$WORK"
