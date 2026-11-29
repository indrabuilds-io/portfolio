// Creates (or updates) the 12 Vercel projects for this repo, their environment variables and domains.
// Account: indrabuilds-io (Hobby). Homepage on indrabuilds.com, apps on <app>.indrabuilds.com.
// Usage: node scripts/vercel-setup.mjs     (reads .env.live, prints no secrets)
import { liveEnv } from "./netlify-api.mjs";
import { vercel } from "./vercel-api.mjs";

const REPO = "indrabuilds-io/portfolio";
const DOMAIN = "indrabuilds.com";
export const APPS = [
  "home", "docudesk", "helpdesk", "teamboard", "clientspace", "bookflow",
  "stockpilot", "dataclean", "invoiceflow", "bugboard", "formforge", "outreachos",
];
export const projectName = (app) => `portfolio-${app}`;
export const appUrl = (app) => (app === "home" ? `https://${DOMAIN}` : `https://${app}.${DOMAIN}`);
const domainsFor = (app) => (app === "home" ? [DOMAIN, `www.${DOMAIN}`] : [`${app}.${DOMAIN}`]);

const env = liveEnv();
const dbUrl = env.DATABASE_URL.replace("[YOUR-PASSWORD]", encodeURIComponent(env.DB_PASSWORD ?? ""));
if (dbUrl.includes("[YOUR-PASSWORD]")) throw new Error("DB_PASSWORD missing in .env.live");
const SECRET = new Set(["DATABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

const shared = {
  DATABASE_URL: dbUrl,
  SUPABASE_URL: env.SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  P10_PORTFOLIO_URL: appUrl("home"),
};

const only = process.argv.slice(2);
for (const app of only.length ? only : APPS) {
  const name = projectName(app);
  let project = await vercel("GET", `/v9/projects/${name}`).catch(() => null);
  const settings = {
    framework: "nextjs",
    rootDirectory: `apps/${app}`,
    sourceFilesOutsideRootDirectory: true,
    nodeVersion: "22.x",
    // npm workspaces: install from the repo root so shared devDependencies (typescript, ...) exist.
    installCommand: "cd ../.. && npm install --no-audit --no-fund",
  };
  if (!project) {
    project = await vercel("POST", "/v11/projects", {
      name, framework: settings.framework, rootDirectory: settings.rootDirectory, gitRepository: { type: "github", repo: REPO },
    });
  }
  await vercel("PATCH", `/v9/projects/${project.id}`, settings);

  const vars = { ...shared };
  if (app === "home") {
    vars.P10_URL_HOME = appUrl("home");
    for (const a of APPS) if (a !== "home") vars[`P10_URL_${a.toUpperCase()}`] = appUrl(a);
  }
  if (app === "bookflow") vars.P10_URL_BOOKFLOW = appUrl("bookflow");
  const body = Object.entries(vars).map(([key, value]) => ({
    key, value, type: SECRET.has(key) ? "sensitive" : "encrypted", target: ["production", "preview"],
  }));
  await vercel("POST", `/v10/projects/${project.id}/env?upsert=true`, body);

  const have = new Set((await vercel("GET", `/v9/projects/${project.id}/domains`)).domains.map((d) => d.name));
  for (const d of domainsFor(app)) {
    if (have.has(d)) continue;
    const opts = d === `www.${DOMAIN}` ? { name: d, redirect: DOMAIN, redirectStatusCode: 308 } : { name: d };
    await vercel("POST", `/v10/projects/${project.id}/domains`, opts);
  }
  console.log(`✓ ${name}  ->  ${appUrl(app)}  (${body.length} settings, git: ${project.link?.repo ?? "linked"})`);
}
