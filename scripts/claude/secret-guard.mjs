#!/usr/bin/env node
// PreToolUse hook for Edit|Write|MultiEdit|NotebookEdit: blocks writing secrets or personal data.
//   1. Blocks edits to secret files (.env*, *.pem, *.key, id_rsa*, secrets/), except .env.example.
//   2. Scans the new text for API keys, tokens, private keys, real emails and phone numbers.
//   3. If gitleaks is installed, also runs `gitleaks stdin` on the new text.
// Exit 2 blocks the tool call and shows the reason to Claude. Needs only Node (no jq).
// False positive? Put `gitleaks:allow` in a comment on that line (gitleaks honors it too), and say why in the commit body.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ALLOW = /(gitleaks|secret-guard):\s*allow/;

const SECRET_PATTERNS = [
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["AWS access key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ["Anthropic key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI-style key", /\bsk-(proj-)?[A-Za-z0-9_-]{32,}/],
  ["Stripe live key", /\b[sr]k_live_[A-Za-z0-9]{16,}/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["JWT", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  [
    "hardcoded credential",
    /\b(api[_-]?key|secret|passw(or)?d|access[_-]?token|auth[_-]?token|client[_-]?secret)\b["']?\s*[:=]\s*["'][^"'\s]{12,}["']/i,
  ],
];

const EMAIL = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}\b/g;
const SAFE_EMAIL_DOMAIN =
  /@(([a-z0-9-]+\.)*example\.(com|org|net)|test|localhost|invalid|users\.noreply\.github\.com|anthropic\.com)$/i;
const PHONE = /(?<![\w.])\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3}[\s.-]?\d{3,4}\b/;

const SECRET_FILE =
  /(^|[\\/])(\.env(\.(?!example$)[^\\/]+)?|[^\\/]+\.(pem|key|p12|pfx)|id_(rsa|ed25519|ecdsa)[^\\/]*|secrets[\\/].*)$/i;

function block(msg) {
  process.stderr.write(`Blocked by secret-guard: ${msg}\n`);
  process.exit(2);
}

let input;
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0); // not hook JSON: nothing to check
}
const ti = input.tool_input ?? {};
const filePath = String(ti.file_path ?? ti.notebook_path ?? "");

if (filePath && SECRET_FILE.test(filePath)) {
  block(`${filePath} looks like a secrets file. Claude must not write secrets. Ask Federico to edit it himself.`);
}

const texts = [];
if (typeof ti.content === "string") texts.push(ti.content);
if (typeof ti.new_string === "string") texts.push(ti.new_string);
if (typeof ti.new_source === "string") texts.push(ti.new_source); // NotebookEdit
if (Array.isArray(ti.edits)) for (const e of ti.edits) if (typeof e?.new_string === "string") texts.push(e.new_string);
const text = texts.join("\n");
if (!text) process.exit(0);

const findings = [];
text.split(/\r?\n/).forEach((line, i) => {
  if (ALLOW.test(line)) return;
  for (const [name, re] of SECRET_PATTERNS) if (re.test(line)) findings.push(`line ${i + 1}: ${name}`);
  for (const m of line.match(EMAIL) ?? []) if (!SAFE_EMAIL_DOMAIN.test(m)) findings.push(`line ${i + 1}: email address (${m})`);
  if (PHONE.test(line)) findings.push(`line ${i + 1}: phone number`);
});

// No shell: a missing gitleaks gives gl.error (ENOENT) and is skipped, never read as a leak.
const gl = spawnSync("gitleaks", ["stdin", "--no-banner", "--redact"], { input: text, encoding: "utf8" });
const glOut = `${gl.stdout ?? ""}\n${gl.stderr ?? ""}`;
if (!gl.error && /leaks found:\s*[1-9]/i.test(glOut)) {
  findings.push(`gitleaks: ${glOut.trim().slice(0, 400)}`);
}

if (findings.length) {
  block(
    `possible secret or personal data in ${filePath || "the edit"}:\n- ${findings.join("\n- ")}\n` +
      "Use placeholders (e.g. user@example.com, import.meta.env.VITE_X) instead. " +
      "If it is a false positive, add a `gitleaks:allow` comment on that line and explain why.",
  );
}
process.exit(0);
