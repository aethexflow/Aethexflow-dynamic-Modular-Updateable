"""Import the real Pages config, preserve bindings, and optionally deploy v1.0.
Python 3.11+, Node 22+, Wrangler authenticated as the Cloudflare owner.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import tempfile
import tomllib
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG_NAMES = ("wrangler.json", "wrangler.jsonc", "wrangler.toml")
NPX = shutil.which("npx.cmd" if os.name == "nt" else "npx")

def command(*args, cwd=ROOT):
    if not NPX:
        raise SystemExit("Node.js / npx not found. Install Node 22+.")
    subprocess.run([NPX, "--yes", "wrangler@4", *args], cwd=cwd, check=True)

def parse_config(path):
    if path.suffix == ".toml":
        return tomllib.loads(path.read_text(encoding="utf-8"))
    raw = path.read_text(encoding="utf-8-sig")
    if path.suffix == ".jsonc":
        # Preserve quoted strings while removing comments and trailing commas.
        token = r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/'
        raw = re.sub(token, lambda m: m[0] if m[0].startswith('"') else "", raw)
        raw = re.sub(r'"(?:\\.|[^"\\])*"|,\s*(?=[}\]])',
                     lambda m: m[0] if m[0].startswith('"') else "", raw)
    return json.loads(raw)

def config_for(project):
    with tempfile.TemporaryDirectory(prefix="aethexflow-cf-") as tmp:
        folder = Path(tmp)
        command("pages", "download", "config", project, cwd=folder)
        found = [folder / name for name in CONFIG_NAMES if (folder / name).is_file()]
        if len(found) != 1:
            raise SystemExit("Expected exactly one downloaded Wrangler configuration.")
        return parse_config(found[0])

def configure(cfg, args):
    if cfg.get("name") != args.project:
        raise SystemExit("Downloaded project does not match the requested project.")
    if "main" in cfg or "assets" in cfg:
        raise SystemExit("Expected a Pages project, not a standalone Worker.")
    cfg["pages_build_output_dir"] = "./dist"
    # Production overrides are non-inheritable: retain preview and production independently.
    environments = cfg.get("env", {})
    prod = environments.get("production")
    target = prod if isinstance(prod, dict) else cfg
    variables = target.setdefault("vars", {})
    for key, value in {
        "AF_MEMBERSHIP_ENABLED": "true",
        "AETHI_DEVICE_GATEWAY_ENABLED": "true",
    }.items():
        variables.setdefault(key, value)
    variables["AF_MEMBERSHIP_ENABLED"] = "true"
    variables["AETHI_DEVICE_GATEWAY_ENABLED"] = "true"
    # Explicit CI configuration overrides; unset values preserve Cloudflare settings.
    for key in ("AETHI_AI_DAILY_VISITOR_LIMIT", "AETHI_AI_DAILY_GLOBAL_LIMIT",
                "AETHI_OPENROUTER_MODEL", "AF_MONTHLY_PRICE_USD_CENTS",
                "AF_MONTHLY_CHECKOUT_URL", "AF_MONTHLY_CHECKOUT_ENABLED",
                "AF_MCP_ENABLED", "AF_TOOLBOX_ENABLED"):
        value = os.environ.get(key)
        if value:
            variables[key] = value
    # Never silently replace or select a database from a different binding.
    databases = target.setdefault("d1_databases", [])
    current = next((x for x in databases if x.get("binding") == "AUDIT_DB"), None)
    if args.database_id:
        database_id = str(uuid.UUID(args.database_id))
        if current and current.get("database_id") != database_id:
            raise SystemExit("AUDIT_DB already points to a different database. Refusing to replace.")
        if not current:
            current = {"binding": "AUDIT_DB", "database_id": database_id}
            if args.database_name:
                current["database_name"] = args.database_name
            databases.append(current)
    if not current or not current.get("database_id"):
        raise SystemExit("Existing AUDIT_DB binding not found. Supply --database-id for your existing D1 database.")
    uuid.UUID(current["database_id"])
    bucket = os.environ.get("CF_MODULE_BUCKET")
    if bucket:
        buckets = target.setdefault("r2_buckets", [])
        current_bucket = next((x for x in buckets if x.get("binding") == "MODULE_RELEASES"), None)
        if current_bucket and current_bucket.get("bucket_name") != bucket:
            raise SystemExit("MODULE_RELEASES already points to a different bucket.")
        if not current_bucket:
            buckets.append({"binding":"MODULE_RELEASES","bucket_name":bucket})
    if args.model:
        if not re.fullmatch(r"@(?:cf|hf)/[A-Za-z0-9._/-]{1,140}", args.model):
            raise SystemExit("Invalid Workers AI model identifier.")
        ai = target.get("ai")
        if ai and ai.get("binding") != "AI":
            raise SystemExit("An existing AI binding has a different name; refusing to replace it.")
        target.setdefault("ai", {"binding": "AI"})
        variables["AETHI_WORKERS_AI_MODEL"] = args.model
    return "production" if target is prod else None

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--project", required=True, help="Exact existing Pages project name")
    ap.add_argument("--database-id", help="Existing AUDIT_DB UUID, only if missing")
    ap.add_argument("--database-name", help="Existing D1 database name")
    ap.add_argument("--model", help="Optional available Workers AI model identifier")
    ap.add_argument("--prebuilt", action="store_true", help="Deploy an already built and stamped dist directory")
    ap.add_argument("--deploy", action="store_true", help="Apply additive D1 SQL and deploy to main")
    args = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", args.project):
        ap.error("Invalid Pages project name")
    if args.database_name and not re.fullmatch(r"[A-Za-z0-9_-]+", args.database_name):
        ap.error("Invalid D1 database name")
    existing = [ROOT / name for name in CONFIG_NAMES if (ROOT / name).exists()]
    if existing:
        raise SystemExit("Existing local Wrangler config found. Back it up and move it aside before importing again.")
    cfg = config_for(args.project)
    production = configure(cfg, args)
    config = ROOT / "wrangler.json"
    # Generated config is local and gitignored. Never print or commit downloaded variables.
    with config.open("x", encoding="utf-8") as out:
        json.dump(cfg, out, indent=2)
        out.write("\n")
    print("Generated local wrangler.json using the existing project configuration.")
    print("Check existing encrypted AUDIT_RATE_SECRET and provider secrets before deployment.")
    if not args.deploy:
        print("No remote changes applied. Review the local configuration; see WRANGLER-SETUP.md.")
        return
    branch = subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip()
    if os.environ.get("GITHUB_ACTIONS") == "true":
        branch = "main" if os.environ.get("GITHUB_REF") == "refs/heads/main" else ""
        actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        if actual != os.environ.get("GITHUB_SHA"):
            raise SystemExit("CI checkout does not match the requested commit.")
    if branch != "main":
        raise SystemExit("Production deployment requires a checkout of main.")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT, text=True).strip():
        raise SystemExit("Tracked source changes present; commit or restore them before production deployment.")
    npm = shutil.which("pnpm.cmd" if os.name == "nt" else "pnpm")
    if not npm:
        raise SystemExit("pnpm not found.")
    sha = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    if not args.prebuilt:
        build_env = {k: v for k, v in os.environ.items() if k not in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_API_KEY")}
        subprocess.run([npm, "install", "--no-frozen-lockfile"], cwd=ROOT, check=True, env=build_env)
        subprocess.run([npm, "run", "build"], cwd=ROOT, check=True,
                       env={**build_env, "AETHEXFLOW_COMMIT_SHA": sha})
    stamp = json.loads((ROOT / "dist" / "version.json").read_text(encoding="utf-8"))
    if stamp.get("commit") != sha:
        raise SystemExit("Build output does not match the checked-out commit.")
    flags = ["--config", str(config)]
    if production:
        flags.extend(["--env", production])
    for file in ("free-audit.sql", "device-gateway.sql", "membership.sql", "module-releases.sql"):
        command("d1", "execute", "AUDIT_DB", "--remote", "--file", str(ROOT / "d1" / file), "--yes", *flags)
    command("pages", "deploy", "dist", "--project-name", args.project, "--branch", "main", "--commit-hash", sha, "--config", str(config))
    print("Wrangler deploy command completed. Check the production URL/version.json for the deployed SHA.")

if __name__ == "__main__":
    main()
