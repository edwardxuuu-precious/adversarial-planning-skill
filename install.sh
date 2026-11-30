#!/usr/bin/env bash
set -euo pipefail

# Cross-runtime installer for verified-planning (adversarial-planning-skill).
# Supports Google Antigravity, OpenAI Codex, and Claude Code.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SKILL_REL="skills/verified-planning"
SKILL_SRC="${SCRIPT_DIR}/${SKILL_REL}"

INSTALL_ANTIGRAVITY=0
INSTALL_CODEX=0
INSTALL_CLAUDE=0
USE_COPY=0
SKIP_HOOKS=0
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [OPTIONS]

Install the verified-planning skill across Antigravity, Codex, and/or Claude Code.

Targets (auto-detects ~/.gemini and ~/.codex if none specified):
  --antigravity   Install plugin to ~/.gemini/config/plugins/verified-planning
  --codex         Link/copy skill to ~/.codex/skills/verified-planning and merge ~/.codex/hooks.json
  --both          Install for both Antigravity and Codex
  --claude-code   Link/copy skill to ~/.claude/skills/verified-planning

Options:
  --copy          Copy files instead of symlinking for Codex / Claude Code
  --no-hooks      Skip registering UserPromptSubmit hook in ~/.codex/hooks.json
  --dry-run       Show planned changes without modifying any files
  -h, --help      Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --antigravity) INSTALL_ANTIGRAVITY=1 ;;
    --codex) INSTALL_CODEX=1 ;;
    --both) INSTALL_ANTIGRAVITY=1; INSTALL_CODEX=1 ;;
    --claude-code|--claude) INSTALL_CLAUDE=1 ;;
    --copy) USE_COPY=1 ;;
    --no-hooks) SKIP_HOOKS=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
  shift
done

if [[ ! -f "${SKILL_SRC}/SKILL.md" ]]; then
  echo "Error: cannot find ${SKILL_SRC}/SKILL.md. Run install.sh from the repository root." >&2
  exit 1
fi

# Auto-detect targets if user passed no explicit target flags
if [[ $INSTALL_ANTIGRAVITY -eq 0 && $INSTALL_CODEX -eq 0 && $INSTALL_CLAUDE -eq 0 ]]; then
  [[ -d "${HOME}/.gemini" ]] && INSTALL_ANTIGRAVITY=1
  [[ -d "${HOME}/.codex" ]] && INSTALL_CODEX=1
  if [[ $INSTALL_ANTIGRAVITY -eq 0 && $INSTALL_CODEX -eq 0 ]]; then
    INSTALL_ANTIGRAVITY=1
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
  echo "  -> Installed plugin (hooks.json auto-discovered by Antigravity)."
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

merge_codex_hooks() {
  local hooks_file="${HOME}/.codex/hooks.json"
  local node_bin
  node_bin="$(find_node)"

  echo "[Codex Hooks] Target: ${hooks_file}"
  if [[ $SKIP_HOOKS -eq 1 ]]; then
    echo "  -> Skipped (--no-hooks)."
    return 0
  fi

  if [[ -z "$node_bin" ]]; then
    echo "  -> Warning: node not found in PATH; skipped automatic ~/.codex/hooks.json merge."
    echo "     Add UserPromptSubmit command manually pointing to: \$HOME/.codex/skills/verified-planning/scripts/hook.mjs"
    return 0
  fi

  "$node_bin" - "$hooks_file" "$DRY_RUN" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");

const hooksFile = process.argv[2];
const dryRun = process.argv[3] === "1";

let data = { hooks: {} };
if (fs.existsSync(hooksFile)) {
  const raw = fs.readFileSync(hooksFile, "utf8").trim();
  if (raw) {
    data = JSON.parse(raw);
  }
}

if (!data || typeof data !== "object" || Array.isArray(data)) {
  console.error("  -> Error: ~/.codex/hooks.json must contain a JSON object.");
  process.exit(1);
}
if (!data.hooks || typeof data.hooks !== "object") data.hooks = {};
if (!Array.isArray(data.hooks.UserPromptSubmit)) data.hooks.UserPromptSubmit = [];

const alreadyRegistered = data.hooks.UserPromptSubmit.some((group) =>
  Array.isArray(group?.hooks) &&
  group.hooks.some((h) => String(h?.command || "").includes("verified-planning/scripts/hook.mjs"))
);

if (alreadyRegistered) {
  console.log("  -> verified-planning hook already registered in ~/.codex/hooks.json; skipping.");
  process.exit(0);
}

const entry = {
  type: "command",
  command: 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH" node "$HOME/.codex/skills/verified-planning/scripts/hook.mjs"',
  timeout: 5,
  statusMessage: "Check verified-planning trigger",
};

if (data.hooks.UserPromptSubmit.length === 0) {
  data.hooks.UserPromptSubmit.push({ hooks: [entry] });
} else {
  if (!Array.isArray(data.hooks.UserPromptSubmit[0].hooks)) {
    data.hooks.UserPromptSubmit[0].hooks = [];
  }
  data.hooks.UserPromptSubmit[0].hooks.push(entry);
}

if (dryRun) {
  console.log("  -> [dry-run] Would register UserPromptSubmit hook in " + hooksFile);
  process.exit(0);
}

fs.mkdirSync(path.dirname(hooksFile), { recursive: true });
fs.writeFileSync(hooksFile, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log("  -> Registered UserPromptSubmit hook in " + hooksFile);
NODE
}

# Resolve canonical skill source (if Antigravity installed to ~/.gemini/..., link Codex to it when copied)
EFFECTIVE_SKILL_SRC="$SKILL_SRC"
if [[ $INSTALL_ANTIGRAVITY -eq 1 ]]; then
  install_antigravity
  if [[ $DRY_RUN -eq 0 && -d "${HOME}/.gemini/config/plugins/verified-planning/${SKILL_REL}" ]]; then
    EFFECTIVE_SKILL_SRC="$(resolve_dir "${HOME}/.gemini/config/plugins/verified-planning/${SKILL_REL}")"
  fi
fi

if [[ $INSTALL_CODEX -eq 1 ]]; then
  install_skill_dir "Codex" "${HOME}/.codex/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
  merge_codex_hooks
fi

if [[ $INSTALL_CLAUDE -eq 1 ]]; then
  install_skill_dir "Claude Code" "${HOME}/.claude/skills/verified-planning" "$EFFECTIVE_SKILL_SRC"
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
