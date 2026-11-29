// Creates (or updates) the 12 Netlify sites for this repo and sets their environment variables.
// Builds are NOT triggered here (each production deploy costs Netlify credits): see netlify-build.mjs.
// No GitHub webhook is added, so pushing code never deploys by itself.
// Usage: node scripts/netlify-setup.mjs        (reads .env.live, prints no secrets)
import { execFileSync } from "node:child_process";
import { netlify, liveEnv } from "./netlify-api.mjs";

const REPO = "indrabuilds-io/portfolio";
const PREFIX = "indrabuilds";
export const APPS = [
  "home", "docudesk", "helpdesk", "teamboard", "clientspace", "bookflow",
  "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos",
];
export const siteName = (app) => (app === "home" ? PREFIX : `${PREFIX}-${app}`);
// The homepage lives on the owner's domain (GoDaddy DNS: A @ 75.2.60.5, CNAME www -> indrabuilds.netlify.app).
export const siteUrl = (app) => (app === "home" ? "https://indrabuilds.com" : `https://${siteName(app)}.netlify.app`);

const env = liveEnv();
const dbUrl = env.DATABASE_URL.replace("[YOUR-PASSWORD]", encodeURIComponent(env.DB_PASSWORD ?? ""));
if (dbUrl.includes("[YOUR-PASSWORD]")) throw new Error("DB_PASSWORD missing in .env.live");

const [account] = await netlify("GET", "/accounts");
const existing = await netlify("GET", "/sites?per_page=100");

// One read-only deploy key lets Netlify clone the private repo.
let keyId;
for (const s of existing) {
  keyId ??= (await netlify("GET", `/sites/${s.id}`)).build_settings?.deploy_key_id;
}
if (!keyId) {
  const key = await netlify("POST", "/deploy_keys");
  execFileSync("gh", ["api", `repos/${REPO}/keys`, "-f", "title=Netlify (read-only)", "-f", `key=${key.public_key}`, "-F", "read_only=true"], { stdio: "ignore" });
  keyId = key.id;
  console.log("✓ deploy key added to GitHub (read-only)");
}

const shared = {
  DATABASE_URL: dbUrl,
  SUPABASE_URL: env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  P10_PORTFOLIO_URL: siteUrl("home"),
  NODE_VERSION: "22",
};

for (const app of APPS) {
  const name = siteName(app);
  let site = existing.find((s) => s.name === name);
  if (!site) site = await netlify("POST", `/${account.slug}/sites`, { name });
  await netlify("PATCH", `/sites/${site.id}`, {
    repo: {
      provider: "manual",
      repo_url: `git@github.com:${REPO}.git`,
      repo_path: `git@github.com:${REPO}.git`,
      repo_branch: "main",
      allowed_branches: ["main"],
      deploy_key_id: keyId,
      base: "",
      package_path: `apps/${app}`,
      cmd: `npm run build -w apps/${app}`,
      dir: `apps/${app}/.next`,
    },
  });

  const bs = (await netlify("GET", `/sites/${site.id}`)).build_settings ?? {};
  if (bs.cmd !== `npm run build -w apps/${app}` || !bs.deploy_key_id) {
    throw new Error(`${name}: build settings did not save: ${JSON.stringify({ cmd: bs.cmd, dir: bs.dir, base: bs.base, pkg: bs.package_path, key: !!bs.deploy_key_id, provider: bs.provider })}`);
  }

  const vars = { ...shared };
  if (app === "home") {
    vars.P10_URL_HOME = siteUrl("home");
    for (const a of APPS) if (a !== "home") vars[`P10_URL_${a.toUpperCase()}`] = siteUrl(a);
  }
  if (app === "bookflow") vars.P10_URL_BOOKFLOW = siteUrl("bookflow");

  const have = new Set((await netlify("GET", `/accounts/${account.id}/env?site_id=${site.id}`)).map((v) => v.key));
  for (const [key, value] of Object.entries(vars)) {
    const values = [{ context: "all", value }];
    if (have.has(key)) await netlify("PUT", `/accounts/${account.id}/env/${key}?site_id=${site.id}`, { key, values });
    else await netlify("POST", `/accounts/${account.id}/env?site_id=${site.id}`, [{ key, values }]);
  }
  console.log(`✓ ${name}  ->  ${siteUrl(app)}  (${Object.keys(vars).length} settings)`);
}
