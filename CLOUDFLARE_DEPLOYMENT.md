# Psykters Nebula - Cloudflare Deployment Guide

## 🚀 Deployment Overview

This guide will help you deploy your Psykters Nebula website to Cloudflare Pages for fast, secure, and global hosting.

## 📋 Prerequisites Checklist

- [ ] Cloudflare account (free tier is sufficient)
- [ ] Domain name (optional - can use Cloudflare's subdomain)
- [ ] All website files ready in the project directory
- [ ] Git repository (GitHub, GitLab, or Bitbucket) - optional but recommended

## 🎯 Deployment Options

### Option 1: Cloudflare Pages (Recommended)
- **Best for**: Static sites like yours
- **Benefits**: Free SSL, CDN, global distribution
- **Setup**: Direct upload or Git integration

### Option 2: Cloudflare SaaS
- **Best for**: Custom domain with existing hosting
- **Benefits**: Keep current host, add Cloudflare proxy
- **Setup**: DNS changes only

---

## 🛠️ Step-by-Step: Cloudflare Pages Deployment

### Step 1: Prepare Your Files

Your current structure is ready for deployment:
```
Psykters Nebula/
├── index.html
├── about.html
├── stories.html
├── gallery.html
├── missions.html
├── journey.html
├── js/
│   └── eko7-chat.js
├── .idea/
├── eko7_env/
├── README.md
├── requirements.txt
└── other files...
```

**Note**: Remove unnecessary files before deployment:
- `.idea/` folder (IDE settings)
- `eko7_env/` folder (Python environment)
- `requirements.txt` (Python dependencies)
- Any development files

### Step 2: Create Cloudflare Account

1. Go to [cloudflare.com](https://cloudflare.com)
2. Click "Sign Up"
3. Use email or Google/GitHub account
4. Verify email address

### Step 3: Set Up Cloudflare Pages

1. **Login to Cloudflare Dashboard**
2. **Select "Pages"** from the left menu
3. **Click "Create a project"**
4. **Choose your setup method:**

#### Method A: Direct Upload (Easiest)
1. Select "Upload assets"
2. Drag and drop your website files
3. Or click "Upload files" and select:
   - `index.html`
   - `about.html`
   - `stories.html`
   - `gallery.html`
   - `missions.html`
   - `journey.html`
   - `js/` folder (entire folder)

#### Method B: Git Integration (Recommended for updates)
1. Connect your Git provider
2. Select your repository
3. Configure build settings:
   - **Framework preset**: None
   - **Build command**: Leave empty
   - **Build output directory**: Leave empty (root folder)

### Step 4: Configure Deployment Settings

1. **Project name**: `psykters-nebula`
2. **Production branch**: `main` (or your default branch)
3. **Root directory**: `/` (if using Git)
4. **Environment variables**: None needed for static site

### Step 5: Deploy

1. **Click "Save and Deploy"**
2. **Wait for deployment** (usually 1-3 minutes)
3. **Get your URL**: `https://psykters-nebula.pages.dev`

---

## 🌐 Custom Domain Setup (Optional)

### Step 1: Add Custom Domain

1. In Cloudflare Pages, go to your project
2. Click "Custom domains"
3. Click "Set up a custom domain"
4. Enter your domain (e.g., `psyktersnebula.com`)

### Step 2: Update DNS

1. **Go to your domain registrar** (GoDaddy, Namecheap, etc.)
2. **Update nameservers** to Cloudflare's:
   - `dina.ns.cloudflare.com`
   - `josh.ns.cloudflare.com`
3. **Wait 24-48 hours** for propagation

### Step 3: Configure DNS Records

1. In Cloudflare DNS settings:
   ```
   Type: A
   Name: @
   Content: 192.0.2.1
   Proxy: Enabled (orange cloud)
   
   Type: CNAME
   Name: www
   Content: psykters-nebula.pages.dev
   Proxy: Enabled (orange cloud)
   ```

---

## 🔧 Post-Deployment Configuration

### SSL Certificate
- **Automatic**: Cloudflare provides free SSL
- **Mode**: Full (strict) for best security
- **Forces HTTPS**: All traffic redirects to HTTPS

### Performance Settings
1. **Caching**: Standard caching level
2. **Auto Minify**: Enable HTML, CSS, JS
3. **Brotli**: Enable for better compression
4. **WebP**: Enable for image optimization

### Security Settings
1. **DDoS Protection**: Enable (free)
2. **Bot Fight Mode**: Enable (free)
3. **SSL/TLS**: Full (strict)
4. **HSTS**: Enable for additional security

---

## 🧪 Testing Your Deployment

### Essential Tests
- [ ] Homepage loads correctly
- [ ] All navigation links work
- [ ] Interactive elements (timeline, zentials, chat) function
- [ ] Mobile responsiveness
- [ ] Eko7 chat functionality
- [ ] Secret portal (if still implemented)
- [ ] All images and assets load

### Performance Testing
1. **Page Speed**: Use Google PageSpeed Insights
2. **Mobile Test**: Check on mobile devices
3. **Different Browsers**: Chrome, Firefox, Safari
4. **Global Test**: Use different geographic locations

---

## 🔄 Updating Your Website

### Method A: Direct Upload
1. Go to Cloudflare Pages dashboard
2. Select your project
3. Click "Upload assets"
4. Upload updated files
5. Deploy

### Method B: Git Integration (Recommended)
1. Update files in your Git repository
2. Commit and push changes
3. Cloudflare automatically redeploys
4. Monitor deployment progress

---

## 📊 Monitoring and Analytics

### Cloudflare Analytics
1. **Go to Analytics** in dashboard
2. **Monitor**: Page views, visitors, bandwidth
3. **Security**: Blocked threats, bot traffic
4. **Performance**: Cache hit ratio, response times

### Additional Analytics (Optional)
- **Google Analytics**: Add tracking code to `<head>`
- **Hotjar**: For heatmaps and session recordings
- **Cloudflare Web Analytics**: Built-in privacy-focused analytics

---

## 🚨 Common Issues and Solutions

### Issue: Site Not Loading
- **Check**: Deployment status in dashboard
- **Fix**: Redeploy or check file structure

### Issue: CSS/JS Not Working
- **Check**: File paths and permissions
- **Fix**: Ensure relative paths are correct

### Issue: Interactive Features Broken
- **Check**: JavaScript console for errors
- **Fix**: Update shared script references

### Issue: Custom Domain Not Working
- **Check**: DNS propagation (24-48 hours)
- **Fix**: Verify nameservers and SSL settings

---

## 💡 Pro Tips

1. **Use Git**: Version control makes updates easier
2. **Optimize Images**: Compress before uploading
3. **Monitor Performance**: Regular speed tests
4. **Backup**: Keep local copies of all files
5. **Security**: Regularly review Cloudflare security settings

---

## 🎉 Success!

Your Psykters Nebula website is now:
- ✅ **Globally distributed** via Cloudflare CDN
- ✅ **Secure** with free SSL certificate
- ✅ **Fast** with automatic optimization
- ✅ **Reliable** with 99.9% uptime
- ✅ **Scalable** for growing traffic

---

## 📞 Support Resources

- **Cloudflare Documentation**: [developers.cloudflare.com](https://developers.cloudflare.com)
- **Cloudflare Community**: [community.cloudflare.com](https://community.cloudflare.com)
- **Status Page**: [www.cloudflarestatus.com](https://www.cloudflarestatus.com)

---

## 🔄 Next Steps

1. **Deploy your site** using this guide
2. **Test all functionality** thoroughly
3. **Set up monitoring** and analytics
4. **Plan regular updates** and maintenance
5. **Consider additional features** (forms, e-commerce, etc.)

Good luck with your deployment! 🌌


---

## Community features (Functions + D1) - added in the 2026 redesign

The site is still deployed from the repo root with **no build command**. What is new:

- `functions/` is compiled automatically by Cloudflare Pages (Git integration) into Pages Functions.
- `_routes.json` limits Function invocations to `/api/*` and `/admin*`, so static pages stay free/unlimited.
- `wrangler.toml` declares the `DB` (D1) binding. When a `wrangler.toml` with `pages_build_output_dir`
  exists, the **dashboard settings for variables/bindings are managed from the file**, so copy the real
  D1 `database_id`, Turnstile site key and Access values into it (none are secrets), and add the two
  **secrets** (`TURNSTILE_SECRET_KEY`, `HASH_SALT`) in the dashboard.
- One-time Cloudflare setup (D1, Turnstile, Access, secrets) is documented step by step in
  `docs/COMMUNITY_PLAN.md`.

## Go-live notes (2026-11)

- **Config source of truth:** `wrangler.toml` (has `pages_build_output_dir`) now defines the D1 binding and plain variables for production and preview. Edit them in the file, not the dashboard.
- **Secrets** (dashboard or `npx wrangler pages secret put NAME --project-name psykters-nebula`, add `--env preview` for previews): `TURNSTILE_SECRET_KEY`, `HASH_SALT` (set), and later `ACCESS_TEAM_DOMAIN` + `ACCESS_AUD`. Until both Access secrets exist, `/admin` and `/api/admin/*` return 503 (closed). Secret changes need a new deployment to take effect.
- **www -> apex:** `functions/_middleware.js` answers `www.psykter.net` with a 301 to `psykter.net` (path and query kept). It only runs if `www.psykter.net` is attached to this Pages project as a custom domain (Pages > psykters-nebula > Custom domains) and its DNS `www` record is a proxied CNAME to `psykters-nebula.pages.dev`. `_routes.json` sends all pages through Functions except static asset folders.
- **Tests:** `node scripts/test-www.mjs` (middleware), `node scripts/test-api.mjs`, `node scripts/test-purge.mjs`, `node scripts/test-access.mjs`.
- **Access configured (2026-11-28):** Access app "psykter.net admin" covers `/admin*` and `/api/admin/*`; `ACCESS_TEAM_DOMAIN` (hostname only, no `https://`) and `ACCESS_AUD` are Pages secrets for production and preview.
