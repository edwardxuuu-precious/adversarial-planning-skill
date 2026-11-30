#!/usr/bin/env bash
set -euo pipefail

# Cross-runtime installer & uninstaller for verified-planning (adversarial-planning-skill).
# Supports Google Antigravity, OpenAI Codex ($CODEX_HOME or ~/.codex), and Claude Code (~/.claude).
# Preserves symlinked dotfiles configs, preserves restrictive matchers, and tolerates spaces in paths.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SKILL_REL="skills/verified-planning"
SKILL_SRC="${SCRIPT_DIR}/${SKILL_REL}"
CODEX_DIR="${CODEX_HOME:-${HOME}/.codex}"
CLAUDE_DIR="${HOME}/.claude"
AGY_PLUGIN_DST="${HOME}/.gemini/config/plugins/verified-planning"

TARGET_ANTIGRAVITY=0
TARGET_CODEX=0
TARGET_CLAUDE=0
USE_COPY=0
SKIP_HOOKS=0
DRY_RUN=0
UNINSTALL=0
HAD_ERROR=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [OPTIONS]

Install or uninstall the verified-planning skill & auto-trigger hooks across
Antigravity, OpenAI Codex, and Claude Code.

Targets (auto-detects ~/.gemini, $CODEX_HOME/~/.codex, ~/.claude if none specified):
  --antigravity   Antigravity plugin (~/.gemini/config/plugins/verified-planning)
  --codex         Codex skill ($CODEX_HOME/skills/verified-planning) + $CODEX_HOME/hooks.json
  --claude-code   Claude Code skill (~/.claude/skills/verified-planning) + ~/.claude/settings.json
  --both          Both Antigravity and Codex
  --all           All three runtimes (Antigravity + Codex + Claude Code)

Options:
  --uninstall     Cleanly remove installed skill/plugin & strip only verified-planning hook entries
  --copy          Copy files instead of symlinking for Codex / Claude Code
  --no-hooks      Skip modifying UserPromptSubmit hooks in Codex / Claude Code configs
  --dry-run       Show planned changes without modifying any files
  -h, --help      Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --antigravity) TARGET_ANTIGRAVITY=1 ;;
    --codex) TARGET_CODEX=1 ;;
    --claude-code|--claude) TARGET_CLAUDE=1 ;;
    --both) TARGET_ANTIGRAVITY=1; TARGET_CODEX=1 ;;
    --all) TARGET_ANTIGRAVITY=1; TARGET_CODEX=1; TARGET_CLAUDE=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --copy) USE_COPY=1 ;;
    --no-hooks) SKIP_HOOKS=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
  shift
done

if [[ $UNINSTALL -eq 0 && ! -f "${SKILL_SRC}/SKILL.md" ]]; then
  echo "Error: cannot find ${SKILL_SRC}/SKILL.md. Run install.sh from the repository root." >&2
  exit 1
fi

if [[ $TARGET_ANTIGRAVITY -eq 0 && $TARGET_CODEX -eq 0 && $TARGET_CLAUDE -eq 0 ]]; then
  [[ -d "${HOME}/.gemini" ]] && TARGET_ANTIGRAVITY=1
  [[ -d "${CODEX_DIR}" ]] && TARGET_CODEX=1
  [[ -d "${CLAUDE_DIR}" ]] && TARGET_CLAUDE=1
  if [[ $TARGET_ANTIGRAVITY -eq 0 && $TARGET_CODEX -eq 0 && $TARGET_CLAUDE -eq 0 ]]; then
    TARGET_ANTIGRAVITY=1
  fi
fi

resolve_dir() {
  local d="$1"
  if [[ -d "$d" ]]; then
    (cd "$d" && pwd -P)
  else
    echo ""
  fi
}

find_node() {
  PATH="${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:${PATH}" command -v node || true
}

install_antigravity() {
  local dst="${AGY_PLUGIN_DST}"
  local dst_real
  dst_real="$(resolve_dir "$dst")"

  echo "[Antigravity] Target: ${dst}"
  if [[ -n "$dst_real" && "$dst_real" == "$SCRIPT_DIR" ]]; then
    echo "  -> Already located at plugin target directory; skipping copy."
    return 0
  fi

  if [[ $DRY_RUN -eq 1 ]]; then
    echo "  -> [dry-run] Would copy plugin files (excluding .git) from ${SCRIPT_DIR} to ${dst}"
    return 0
  fi

  mkdir -p "$(dirname "$dst")"
  rm -rf "$dst"
  mkdir -p "$dst"
  cp "${SCRIPT_DIR}/plugin.json" "${SCRIPT_DIR}/hooks.json" "${SCRIPT_DIR}/README.md" "${dst}/"
  [[ -f "${SCRIPT_DIR}/README.zh-CN.md" ]] && cp "${SCRIPT_DIR}/README.zh-CN.md" "${dst}/"
  [[ -f "${SCRIPT_DIR}/LICENSE" ]] && cp "${SCRIPT_DIR}/LICENSE" "${dst}/"
  [[ -f "${SCRIPT_DIR}/CHANGELOG.md" ]] && cp "${SCRIPT_DIR}/CHANGELOG.md" "${dst}/"
  cp -R "${SCRIPT_DIR}/skills" "${dst}/skills"
  [[ -d "${SCRIPT_DIR}/examples" ]] && cp -R "${SCRIPT_DIR}/examples" "${dst}/examples"
  [[ -d "${SCRIPT_DIR}/evals" ]] && cp -R "${SCRIPT_DIR}/evals" "${dst}/evals"
  echo "  -> Installed plugin (hooks.json auto-discovered by Antigravity)."
}

uninstall_antigravity() {
  local dst="${AGY_PLUGIN_DST}"
  local dst_real
  dst_real="$(resolve_dir "$dst")"

  echo "[Antigravity] Uninstall target: ${dst}"
  if [[ ! -e "$dst" && ! -L "$dst" ]]; then
    echo "  -> Not installed; skipping."
    return 0
  fi
  if [[ -n "$dst_real" && "$dst_real" == "$SCRIPT_DIR" ]]; then
    echo "  -> Safety guard: refusing to delete ${dst} because install.sh is running from inside that directory."
    echo "     Clone elsewhere or remove ${dst} manually if you really want to delete this repo."
    return 0
  fi

  # Warn BEFORE dry-run early return, using strict "/" boundary check so sibling prefixes never collide!
  if [[ -n "$dst_real" ]]; then
    for other_link in "${CODEX_DIR}/skills/verified-planning" "${CLAUDE_DIR}/skills/verified-planning"; do
      if [[ -L "$other_link" ]]; then
        local other_real
        other_real="$(resolve_dir "$other_link")"
        if [[ -n "$other_real" && ("$other_real" == "$dst_real" || "$other_real" == "${dst_real}/"*) ]]; then
          if [[ ("$other_link" == "${CODEX_DIR}/"* && $TARGET_CODEX -eq 0) || ("$other_link" == "${CLAUDE_DIR}/"* && $TARGET_CLAUDE -eq 0) ]]; then
            echo "  -> Warning: ${other_link} symlinks into ${dst} and will become broken. Re-run with --copy or --uninstall --all."
          fi
        fi
      fi
    done
  fi

  if [[ $DRY_RUN -eq 1 ]]; then
    echo "  -> [dry-run] Would remove ${dst}"
    return 0
  fi

  rm -rf "$dst"
  echo "  -> Removed ${dst}"
}

install_skill_dir() {
  local label="$1"
  local dst="$2"
  local src_base="$3"

  echo "[${label}] Target: ${dst}"
  if [[ $USE_COPY -eq 0 ]]; then
    if [[ -L "$dst" ]]; then
      local link_target
      link_target="$(resolve_dir "$dst")"
      if [[ -n "$link_target" && "$link_target" == "$src_base" ]]; then
        echo "  -> Symlink already points to ${src_base}; skipping."
        return 0
      fi
    fi
    if [[ $DRY_RUN -eq 1 ]]; then
      echo "  -> [dry-run] Would symlink ${dst} -> ${src_base}"
      return 0
    fi
    mkdir -p "$(dirname "$dst")"
    rm -rf "$dst"
    ln -s "$src_base" "$dst"
    echo "  -> Symlinked ${dst} -> ${src_base}"
  else
    local dst_real
    dst_real="$(resolve_dir "$dst")"
    if [[ -n "$dst_real" && "$dst_real" == "$src_base" ]]; then
      echo "  -> Target is identical to source; skipping copy."
      return 0
    fi
    if [[ $DRY_RUN -eq 1 ]]; then
      echo "  -> [dry-run] Would copy ${src_base} to ${dst}"
      return 0
    fi
    mkdir -p "$(dirname "$dst")"
    rm -rf "$dst"
    cp -R "$src_base" "$dst"
    echo "  -> Copied skill directory to ${dst}"
  fi
}

uninstall_skill_dir() {
  local label="$1"
  local dst="$2"

  echo "[${label}] Uninstall target: ${dst}"
  if [[ ! -e "$dst" && ! -L "$dst" ]]; then
    echo "  -> Not installed; skipping."
    return 0
  fi
  if [[ $DRY_RUN -eq 1 ]]; then
    echo "  -> [dry-run] Would remove ${dst}"
    return 0
  fi
  rm -rf "$dst"
  echo "  -> Removed ${dst}"
}

merge_user_prompt_hook() {
  local label="$1"
  local config_file="$2"
  local hook_cmd="$3"
  local include_status="$4"
  local include_matcher="$5"
  local node_bin
  node_bin="$(find_node)"

  echo "[${label} Hooks] Target: ${config_file}"
  if [[ $SKIP_HOOKS -eq 1 ]]; then
    echo "  -> Skipped (--no-hooks)."
    return 0
  fi

  if [[ -z "$node_bin" ]]; then
    echo "  -> Warning: node not found in PATH; skipped automatic ${config_file} merge."
    echo "     Add UserPromptSubmit command manually: ${hook_cmd}"
    return 0
  fi

  if ! "$node_bin" - "$config_file" "$hook_cmd" "$include_status" "$include_matcher" "$DRY_RUN" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");

const configFile = process.argv[2];
const hookCmd = process.argv[3];
const includeStatus = process.argv[4] === "1";
const includeMatcher = process.argv[5] === "1";
const dryRun = process.argv[6] === "1";

let data = {};
let targetFile = configFile;
let origMode = null;

// Preserve both live and dangling dotfiles-managed symlinks by resolving the symlink target chain!
let isSymlink = false;
try {
  isSymlink = fs.lstatSync(configFile).isSymbolicLink();
} catch {
  isSymlink = false;
}

if (fs.existsSync(configFile)) {
  targetFile = fs.realpathSync(configFile);
  origMode = fs.statSync(targetFile).mode;
  const raw = fs.readFileSync(targetFile, "utf8").replace(/^\uFEFF/, "").trim();
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch (err) {
      console.error(`  -> Error: ${configFile} contains invalid JSON (${err.message}). Fix it manually before merging hooks.`);
      process.exit(1);
    }
  }
} else if (isSymlink) {
  let cur = configFile;
  for (let depth = 0; depth < 16; depth++) {
    try {
      if (!fs.lstatSync(cur).isSymbolicLink()) break;
      const linkTarget = fs.readlinkSync(cur);
      cur = path.resolve(path.dirname(cur), linkTarget);
    } catch {
      break;
    }
  }
  targetFile = cur;
}

if (!data || typeof data !== "object" || Array.isArray(data)) {
  console.error(`  -> Error: ${configFile} must contain a JSON object.`);
  process.exit(1);
}
if (!data.hooks) {
  data.hooks = {};
} else if (Array.isArray(data.hooks) && data.hooks.length === 0) {
  data.hooks = {};
} else if (typeof data.hooks !== "object" || Array.isArray(data.hooks)) {
  console.error(`  -> Error: ${configFile} "hooks" must be a JSON object.`);
  process.exit(1);
}
if (data.hooks.UserPromptSubmit === undefined) {
  data.hooks.UserPromptSubmit = [];
} else if (!Array.isArray(data.hooks.UserPromptSubmit)) {
  console.error(`  -> Error: ${configFile} "hooks.UserPromptSubmit" must be an array.`);
  process.exit(1);
}

const alreadyRegistered = data.hooks.UserPromptSubmit.some((group) =>
  group &&
  typeof group === "object" &&
  Array.isArray(group.hooks) &&
  group.hooks.some((h) => String(h?.command || "").includes("verified-planning/scripts/hook.mjs"))
);

if (alreadyRegistered) {
  console.log(`  -> verified-planning hook already registered in ${configFile}; skipping.`);
  process.exit(0);
}

const entry = {
  type: "command",
  command: hookCmd,
  timeout: 5,
};
if (includeStatus) {
  entry.statusMessage = "Check verified-planning trigger";
}

const catchAllGroup = data.hooks.UserPromptSubmit.find(
  (g) =>
    g &&
    typeof g === "object" &&
    !Array.isArray(g) &&
    (g.matcher === undefined || g.matcher === "" || g.matcher === "*") &&
    Array.isArray(g.hooks)
);

if (catchAllGroup) {
  catchAllGroup.hooks.push(entry);
} else {
  const newGroup = includeMatcher ? { matcher: "", hooks: [entry] } : { hooks: [entry] };
  data.hooks.UserPromptSubmit.push(newGroup);
}

if (dryRun) {
  console.log(`  -> [dry-run] Would register UserPromptSubmit hook in ${configFile}`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(targetFile), { recursive: true });
const tmpFile = `${targetFile}.tmp.${process.pid}`;
fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2) + "\n", origMode ? { encoding: "utf8", mode: origMode } : "utf8");
fs.renameSync(tmpFile, targetFile);
console.log(`  -> Registered UserPromptSubmit hook in ${configFile}`);
NODE
  then
    HAD_ERROR=1
  fi
}

remove_user_prompt_hook() {
  local label="$1"
  local config_file="$2"
  local node_bin
  node_bin="$(find_node)"

  echo "[${label} Hooks] Uninstall target: ${config_file}"
  if [[ $SKIP_HOOKS -eq 1 ]]; then
    if [[ -f "$config_file" ]] && grep -q "verified-planning/scripts/hook.mjs" "$config_file" 2>/dev/null; then
      echo "  -> Warning: skipped (--no-hooks), but ${config_file} still references verified-planning/scripts/hook.mjs (dangling hook)."
    else
      echo "  -> Skipped (--no-hooks)."
    fi
    return 0
  fi
  if [[ ! -f "$config_file" ]]; then
    echo "  -> Config file not found; skipping."
    return 0
  fi
  if [[ -z "$node_bin" ]]; then
    echo "  -> Warning: node not found in PATH; remove verified-planning entry manually from ${config_file}."
    return 0
  fi

  if ! "$node_bin" - "$config_file" "$DRY_RUN" <<'NODE'
const fs = require("node:fs");

const configFile = process.argv[2];
const dryRun = process.argv[3] === "1";

const targetFile = fs.realpathSync(configFile);
const origMode = fs.statSync(targetFile).mode;
const raw = fs.readFileSync(targetFile, "utf8").replace(/^\uFEFF/, "").trim();
if (!raw) {
  console.log(`  -> Empty config file; skipping.`);
  process.exit(0);
}

let data;
try {
  data = JSON.parse(raw);
} catch (err) {
  console.error(`  -> Error: ${configFile} contains invalid JSON (${err.message}). Fix it manually.`);
  process.exit(1);
}

if (!data || typeof data !== "object" || Array.isArray(data) || !data.hooks || typeof data.hooks !== "object" || Array.isArray(data.hooks) || !Array.isArray(data.hooks.UserPromptSubmit)) {
  console.log(`  -> No UserPromptSubmit hooks found; skipping.`);
  process.exit(0);
}

let removed = 0;
const nextGroups = [];
for (const group of data.hooks.UserPromptSubmit) {
  if (!group || typeof group !== "object" || !Array.isArray(group.hooks)) {
    nextGroups.push(group);
    continue;
  }
  const before = group.hooks.length;
  const filtered = group.hooks.filter(
    (h) => !String(h?.command || "").includes("verified-planning/scripts/hook.mjs")
  );
  const delta = before - filtered.length;
  removed += delta;
  if (delta > 0 && filtered.length === 0) {
    continue;
  }
  nextGroups.push(delta > 0 ? { ...group, hooks: filtered } : group);
}

if (removed === 0) {
  console.log(`  -> No verified-planning hook entry found in ${configFile}; skipping.`);
  process.exit(0);
}

if (nextGroups.length === 0) {
  delete data.hooks.UserPromptSubmit;
} else {
  data.hooks.UserPromptSubmit = nextGroups;
}
if (Object.keys(data.hooks).length === 0) {
  delete data.hooks;
}

if (dryRun) {
  console.log(`  -> [dry-run] Would remove ${removed} verified-planning hook entry from ${configFile}`);
  process.exit(0);
}

const tmpFile = `${targetFile}.tmp.${process.pid}`;
fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2) + "\n", { encoding: "utf8", mode: origMode });
fs.renameSync(tmpFile, targetFile);
console.log(`  -> Removed ${removed} verified-planning hook entry from ${configFile}`);
NODE
  then
    HAD_ERROR=1
  fi
}

if [[ $UNINSTALL -eq 1 ]]; then
  # Uninstall Codex & Claude Code BEFORE Antigravity so a malformed JSON in one runtime never leaves broken symlinks in another!
  if [[ $TARGET_CODEX -eq 1 ]]; then
    uninstall_skill_dir "Codex" "${CODEX_DIR}/skills/verified-planning"
    remove_user_prompt_hook "Codex" "${CODEX_DIR}/hooks.json"
  fi
  if [[ $TARGET_CLAUDE -eq 1 ]]; then
    uninstall_skill_dir "Claude Code" "${CLAUDE_DIR}/skills/verified-planning"
    remove_user_prompt_hook "Claude Code" "${CLAUDE_DIR}/settings.json"
  fi
  [[ $TARGET_ANTIGRAVITY -eq 1 ]] && uninstall_antigravity
  echo ""
  if [[ $HAD_ERROR -ne 0 ]]; then
    echo "Uninstall finished with errors (see messages above)." >&2
    exit 1
  elif [[ $DRY_RUN -eq 1 ]]; then
    echo "Uninstall dry-run complete. No files were modified."
  else
    echo "Uninstall complete."
  fi
  exit 0
fi

# Resolve canonical skill source consistently (including in --dry-run)
EFFECTIVE_SKILL_SRC="$SKILL_SRC"
if [[ $TARGET_ANTIGRAVITY -eq 1 ]]; then
  install_antigravity
  if [[ $DRY_RUN -eq 1 ]]; then
    EFFECTIVE_SKILL_SRC="${AGY_PLUGIN_DST}/${SKILL_REL}"
  elif [[ -d "${AGY_PLUGIN_DST}/${SKILL_REL}" ]]; then
    EFFECTIVE_SKILL_SRC="$(resolve_dir "${AGY_PLUGIN_DST}/${SKILL_REL}")"
  fi
fi

if [[ $TARGET_CODEX -eq 1 ]]; then
  install_skill_dir "Codex" "${CODEX_DIR}/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
  merge_user_prompt_hook \
    "Codex" \
    "${CODEX_DIR}/hooks.json" \
    'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" node "${CODEX_HOME:-$HOME/.codex}/skills/verified-planning/scripts/hook.mjs"' \
    "1" \
    "0"
fi

if [[ $TARGET_CLAUDE -eq 1 ]]; then
  install_skill_dir "Claude Code" "${CLAUDE_DIR}/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
  merge_user_prompt_hook \
    "Claude Code" \
    "${CLAUDE_DIR}/settings.json" \
    'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" node "$HOME/.claude/skills/verified-planning/scripts/hook.mjs"' \
    "0" \
    "1"
fi

echo ""
if [[ $HAD_ERROR -ne 0 ]]; then
  echo "Install finished with errors (see messages above)." >&2
  exit 1
elif [[ $DRY_RUN -eq 1 ]]; then
  echo "Dry-run complete. No files were modified."
else
  echo "Done! Verify your installation anytime with:"
  echo "  node \"${EFFECTIVE_SKILL_SRC}/scripts/verify_all.mjs\""
  echo "Disable automatic hook triggering anytime with:"
  echo "  export VERIFIED_PLANNING_HOOK=off"
fi
