import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

// `check` runs `eslint ../..` from this package, so anchor the project service at
// the repo root instead of the process cwd.
const tsconfigRootDir = fileURLToPath(new URL("../..", import.meta.url));

export default [
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/node_modules/**",
      "**/.turbo/**",
      "**/.venv/**",
      "**/.mypy_cache/**",
      "**/.pytest_cache/**",
      "**/.ruff_cache/**",
      "**/__pycache__/**",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir },
    },
    // Only `rules` is needed for rule resolution; `tseslint.plugin.configs` is
    // self-referential, which makes the config unserializable.
    plugins: { "@typescript-eslint": { rules: tseslint.plugin.rules } },
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];
