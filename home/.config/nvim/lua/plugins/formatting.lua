return {
  -- The oxc and prettier extras both append their formatter to every filetype
  -- they support, which would run two formatters on the same file.
  -- This override makes the split explicit:
  --   oxc-polish (oxfmt, then our look, by the project's own version and
  --   oxfmt.config.ts) owns its filetypes; bare oxfmt would wipe the look.
  --   prettier only covers what oxc-polish cannot handle.
  {
    "stevearc/conform.nvim",
    opts = {
      formatters = {
        ["oxc-polish"] = function()
          return {
            command = "bun",
            args = { "x", "--bun", "--no-install", "oxc-polish", "$FILENAME" },
            stdin = false,
            cwd = require("conform.util").root_file({ "oxfmt.config.ts" }),
            require_cwd = true,
          }
        end,
      },
      formatters_by_ft = {
        javascript = { "oxc-polish" },
        javascriptreact = { "oxc-polish" },
        typescript = { "oxc-polish" },
        typescriptreact = { "oxc-polish" },
        json = { "oxc-polish" },
        jsonc = { "oxc-polish" },
        css = { "oxc-polish" },
        graphql = { "prettier" },
        markdown = { "prettier" },
        ["markdown.mdx"] = { "prettier" },
        yaml = { "prettier" },
        html = { "prettier" },
        scss = { "prettier" },
        less = { "prettier" },
      },
    },
  },
}
