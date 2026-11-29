import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // Issue #25 : les dépendances entre couches deviennent mécaniques
  // (règles .claude/rules/), plus seulement documentées.
  {
    // Seule la couche données parle à la base.
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@libsql", "@libsql/*"],
              message:
                "Seul src/server/data/ importe le client de base (@libsql/client).",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/data/**/*.ts"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    // La présentation ne voit les données que par getContactsService().
    files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@libsql", "@libsql/*"],
              message:
                "Seul src/server/data/ importe le client de base (@libsql/client).",
            },
            {
              // Négation « ! » : la porte d'entrée contacts-service est seule autorisée.
              group: ["@/server/data/*", "!@/server/data/contacts-service"],
              message:
                "src/app/ et src/components/ n'accèdent aux données que par contacts-service (getContactsService).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
