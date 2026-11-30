#!/usr/bin/env bash
set -euo pipefail

# Cross-runtime installer & uninstaller for verified-planning (adversarial-planning-skill).
# Supports Google Antigravity, OpenAI Codex, and Claude Code.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SKILL_REL="skills/verified-planning"
SKILL_SRC="${SCRIPT_DIR}/${SKILL_REL}"

TARGET_ANTIGRAVITY=0
TARGET_CODEX=0
TARGET_CLAUDE=0
USE_COPY=0
SKIP_HOOKS=0
DRY_RUN=0
UNINSTALL=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [OPTIONS]

Install or uninstall the verified-planning skill & auto-trigger hooks across
Antigravity, OpenAI Codex, and Claude Code.

Targets (auto-detects ~/.gemini, ~/.codex, ~/.claude if none specified):
  --antigravity   Antigravity plugin (~/.gemini/config/plugins/verified-planning)
  --codex         Codex skill (~/.codex/skills/verified-planning) + ~/.codex/hooks.json
  --claude-code   Claude Code skill (~/.claude/skills/verified-planning) + ~/.claude/settings.json
  --both          Both Antigravity and Codex
  --all           All three runtimes (Antigravity + Codex + Claude Code)

Options:
  --uninstall     Cleanly remove installed skill/plugin & strip only verified-planning hook entries
  --copy          Copy files instead of symlinking for Codex / Claude Code
  --no-hooks      Skip registering UserPromptSubmit hooks in Codex / Claude Code configs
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

# Auto-detect targets if user passed no explicit target flags
if [[ $TARGET_ANTIGRAVITY -eq 0 && $TARGET_CODEX -eq 0 && $TARGET_CLAUDE -eq 0 ]]; then
  [[ -d "${HOME}/.gemini" ]] && TARGET_ANTIGRAVITY=1
  [[ -d "${HOME}/.codex" ]] && TARGET_CODEX=1
  [[ -d "${HOME}/.claude" ]] && TARGET_CLAUDE=1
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
  local dst="${HOME}/.gemini/config/plugins/verified-planning"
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
  cp -R "${SCRIPT_DIR}/skills" "${dst}/skills"
  [[ -d "${SCRIPT_DIR}/examples" ]] && cp -R "${SCRIPT_DIR}/examples" "${dst}/examples"
  [[ -d "${SCRIPT_DIR}/evals" ]] && cp -R "${SCRIPT_DIR}/evals" "${dst}/evals"
  echo "  -> Installed plugin (hooks.json auto-discovered by Antigravity)."
}

uninstall_antigravity() {
  local dst="${HOME}/.gemini/config/plugins/verified-planning"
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
      if [[ "$link_target" == "$src_base" ]]; then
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

  "$node_bin" - "$config_file" "$hook_cmd" "$include_status" "$DRY_RUN" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");

const configFile = process.argv[2];
const hookCmd = process.argv[3];
const includeStatus = process.argv[4] === "1";
const dryRun = process.argv[5] === "1";

let data = {};
if (fs.existsSync(configFile)) {
  const raw = fs.readFileSync(configFile, "utf8").trim();
  if (raw) {
    data = JSON.parse(raw);
  }
}

if (!data || typeof data !== "object" || Array.isArray(data)) {
  console.error(`  -> Error: ${configFile} must contain a JSON object.`);
  process.exit(1);
}
if (!data.hooks || typeof data.hooks !== "object") data.hooks = {};
if (!Array.isArray(data.hooks.UserPromptSubmit)) data.hooks.UserPromptSubmit = [];

const alreadyRegistered = data.hooks.UserPromptSubmit.some((group) =>
  Array.isArray(group?.hooks) &&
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

if (data.hooks.UserPromptSubmit.length === 0) {
  data.hooks.UserPromptSubmit.push({ hooks: [entry] });
} else {
  if (!Array.isArray(data.hooks.UserPromptSubmit[0].hooks)) {
    data.hooks.UserPromptSubmit[0].hooks = [];
  }
  data.hooks.UserPromptSubmit[0].hooks.push(entry);
}

if (dryRun) {
  console.log(`  -> [dry-run] Would register UserPromptSubmit hook in ${configFile}`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(configFile), { recursive: true });
fs.writeFileSync(configFile, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`  -> Registered UserPromptSubmit hook in ${configFile}`);
NODE
}

remove_user_prompt_hook() {
  local label="$1"
  local config_file="$2"
  local node_bin
  node_bin="$(find_node)"

  echo "[${label} Hooks] Uninstall target: ${config_file}"
  if [[ ! -f "$config_file" ]]; then
    echo "  -> Config file not found; skipping."
    return 0
  fi
  if [[ -z "$node_bin" ]]; then
    echo "  -> Warning: node not found in PATH; remove verified-planning entry manually from ${config_file}."
    return 0
  fi

  "$node_bin" - "$config_file" "$DRY_RUN" <<'NODE'
const fs = require("node:fs");

const configFile = process.argv[2];
const dryRun = process.argv[3] === "1";

const raw = fs.readFileSync(configFile, "utf8").trim();
if (!raw) {
  console.log(`  -> Empty config file; skipping.`);
  process.exit(0);
}

const data = JSON.parse(raw);
if (!data?.hooks || !Array.isArray(data.hooks.UserPromptSubmit)) {
  console.log(`  -> No UserPromptSubmit hooks found; skipping.`);
  process.exit(0);
}

let removed = 0;
data.hooks.UserPromptSubmit = data.hooks.UserPromptSubmit
  .map((group) => {
    if (!group || !Array.isArray(group.hooks)) return group;
    const before = group.hooks.length;
    const filtered = group.hooks.filter(
      (h) => !String(h?.command || "").includes("verified-planning/scripts/hook.mjs")
    );
    removed += before - filtered.length;
    return { ...group, hooks: filtered };
  })
  .filter((group) => !Array.isArray(group?.hooks) || group.hooks.length > 0);

if (data.hooks.UserPromptSubmit.length === 0) {
  delete data.hooks.UserPromptSubmit;
}

if (removed === 0) {
  console.log(`  -> No verified-planning hook entry found in ${configFile}; skipping.`);
  process.exit(0);
}

if (dryRun) {
  console.log(`  -> [dry-run] Would remove ${removed} verified-planning hook entry from ${configFile}`);
  process.exit(0);
}

fs.writeFileSync(configFile, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`  -> Removed ${removed} verified-planning hook entry from ${configFile}`);
NODE
}

if [[ $UNINSTALL -eq 1 ]]; then
  [[ $TARGET_ANTIGRAVITY -eq 1 ]] && uninstall_antigravity
  if [[ $TARGET_CODEX -eq 1 ]]; then
    uninstall_skill_dir "Codex" "${HOME}/.codex/skills/verified-planning"
    remove_user_prompt_hook "Codex" "${HOME}/.codex/hooks.json"
  fi
  if [[ $TARGET_CLAUDE -eq 1 ]]; then
    uninstall_skill_dir "Claude Code" "${HOME}/.claude/skills/verified-planning"
    remove_user_prompt_hook "Claude Code" "${HOME}/.claude/settings.json"
  fi
  echo ""
  if [[ $DRY_RUN -eq 1 ]]; then
    echo "Uninstall dry-run complete. No files were modified."
  else
    echo "Uninstall complete."
  fi
  exit 0
fi

# Resolve canonical skill source (if Antigravity installed to ~/.gemini/..., link Codex/Claude to it when copied)
EFFECTIVE_SKILL_SRC="$SKILL_SRC"
if [[ $TARGET_ANTIGRAVITY -eq 1 ]]; then
  install_antigravity
  if [[ $DRY_RUN -eq 0 && -d "${HOME}/.gemini/config/plugins/verified-planning/${SKILL_REL}" ]]; then
    EFFECTIVE_SKILL_SRC="$(resolve_dir "${HOME}/.gemini/config/plugins/verified-planning/${SKILL_REL}")"
  fi
fi

if [[ $TARGET_CODEX -eq 1 ]]; then
  install_skill_dir "Codex" "${HOME}/.codex/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
  merge_user_prompt_hook \
    "Codex" \
    "${HOME}/.codex/hooks.json" \
    'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" node "$HOME/.codex/skills/verified-planning/scripts/hook.mjs"' \
    "1"
fi

if [[ $TARGET_CLAUDE -eq 1 ]]; then
  install_skill_dir "Claude Code" "${HOME}/.claude/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
  merge_user_prompt_hook \
    "Claude Code" \
    "${HOME}/.claude/settings.json" \
    'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" node "$HOME/.claude/skills/verified-planning/scripts/hook.mjs"' \
    "0"
fi

echo ""
if [[ $DRY_RUN -eq 1 ]]; then
  echo "Dry-run complete. No files were modified."
else
  echo "Done! Verify your installation anytime with:"
  echo "  node \"${EFFECTIVE_SKILL_SRC}/scripts/verify_all.mjs\""
  echo "Disable automatic hook triggering anytime with:"
  echo "  export VERIFIED_PLANNING_HOOK=off"
fi
