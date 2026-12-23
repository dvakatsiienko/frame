-- the folder with the file's nearest oxfmt.config.ts, never one above its own repo; a repo that installs no
-- oxc-polish has none, since bun would climb on and take the one of a repo around it
local function polish_root(_, ctx)
  local config = vim.fs.root(ctx.dirname, "oxfmt.config.ts")
  local repo = vim.fs.root(ctx.dirname, ".git")
  if not config or repo and #config < #repo then
    return nil
  end
  local bin = vim.fs.find("node_modules/.bin/oxc-polish", {
    path = config,
    stop = repo and vim.fs.dirname(repo),
    upward = true,
  })
  return bin[1] and config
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
        -- the oxc extra gives vue, svelte and astro bare oxfmt, in any repo
        oxfmt = {
          condition = function(self, ctx)
            return polish_root(self, ctx) ~= nil
          end,
        },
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
