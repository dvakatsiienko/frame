-- the folder with the file's nearest oxfmt.config.ts, never one above its own repo
local function polish_root(_, ctx)
  local config = vim.fs.root(ctx.dirname, "oxfmt.config.ts")
  local repo = vim.fs.root(ctx.dirname, ".git")
  return config and (not repo or #config >= #repo) and config or nil
end

local polish = { "x", "--bun", "--no-install", "oxc-polish" }

-- conform hands the formatter a copy under another name, which a config's ignorePatterns can't match, so the
-- file's real name is asked first: exit 2 is «nothing to polish here»
local function is_ours(self, ctx)
  local root = polish_root(self, ctx)
  local file = vim.api.nvim_buf_get_name(ctx.buf)
  if not root or vim.fn.filereadable(file) == 0 then
    return root ~= nil
  end
  local cmd = vim.list_extend({ "bun" }, polish)
  vim.list_extend(cmd, { "--check", file })
  return vim.system(cmd, { cwd = root }):wait(3000).code ~= 2
end

-- never the language server in its place: it would format what the project left out
local ours = { "oxc-polish", lsp_format = "never" }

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
            args = vim.list_extend(vim.deepcopy(polish), { "$FILENAME" }),
            stdin = false,
            cwd = polish_root,
            condition = is_ours,
          }
        end,
      },
      formatters_by_ft = {
        javascript = ours,
        javascriptreact = ours,
        typescript = ours,
        typescriptreact = ours,
        json = ours,
        jsonc = ours,
        css = ours,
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
