// One lint setup for the whole monorepo: TypeScript, React hooks and Next.js rules.
// Run: npm run lint   (CI runs it on every push)
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import next from "@next/eslint-plugin-next";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/.next/**", "**/.data/**", "**/.shots/**", "**/next-env.d.ts", "**/*.tsbuildinfo"] },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks, "@next/next": next },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...next.configs.recommended.rules,
      ...next.configs["core-web-vitals"].rules,
      "@next/next/no-html-link-for-pages": "off", // links to route handlers and other apps are plain <a> on purpose
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
      // Off on purpose (docs/CONVENTIONS.md): values only the browser knows (time zone, screen size, user agent) are read
      // in an effect after hydration, and server data replaces optimistic state when it changes. Both set state in an effect.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Pages are Server Components: they run once per request, so reading the clock there is correct.
  { files: ["apps/*/app/**/page.tsx"], rules: { "react-hooks/purity": "off" } },
  { files: ["**/*.mjs"], rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }] } },
);
