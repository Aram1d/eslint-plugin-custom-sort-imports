import { ESLint } from "eslint";
import sortImports from "./rules/sort-imports.js";

const plugin: ESLint.Plugin = {
  meta: {
    name: "eslint-plugin-custom-sort-imports",
    version: "0.1.0"
  },
  rules: { "sort-imports": sortImports }
};

export const configs = {
  recommended: {
    plugins: ["eslint-plugin-custom-sort-imports"],
    rules: {
      [`eslint-plugin-custom-sort-imports/sort-import`]: ["error"]
    }
  }
};

export const rules = {
  "sort-imports": sortImports
};

export default plugin;
