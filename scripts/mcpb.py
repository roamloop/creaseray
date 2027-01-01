"""Build and check the local stdio bundle. No registry operations."""
import argparse
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

FILES = ("manifest.json", "creaseray.mjs", "LICENSE", "SKILL.md", "agents/openai.yaml")
ROOT = Path(__file__).resolve().parent.parent


def build():
    # Fixed timestamps, modes, order and stored entries make the checksum
    # independent of timezone, working tree metadata and compression library.
    buf = io.BytesIO()
    with ZipFile(buf, "w", compression=ZIP_STORED) as bundle:
        for name in FILES:
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if name == "creaseray.mjs" else 0o100644) << 16
            bundle.writestr(info, (ROOT / name).read_bytes())
    return buf.getvalue()


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--update", action="store_true", help="Refresh the local checksum and target in server.json")
    args = cli.parse_args()
    data = build()
    checksum = hashlib.sha256(data).hexdigest()
    version = json.loads((ROOT / "package.json").read_text())["version"]
    if json.loads((ROOT / "manifest.json").read_text())["version"] != version:
        raise SystemExit("Version mismatch")
    destination = ROOT / "release" / f"creaseray-{version}.mcpb"
    desc = ROOT / "server.json"
    server = json.loads(desc.read_text())
    repo = server["repository"]["url"]
    target = f"{repo}/releases/download/v{version}/{destination.name}"
    if args.update:
        server["version"] = version
        server["packages"][0].update(identifier=target, fileSha256=checksum)
        desc.write_text(json.dumps(server, ensure_ascii=False, indent=2) + "\n")
    if (server["version"] != version or server["packages"][0]["identifier"] != target
            or server["packages"][0]["fileSha256"] != checksum):
        raise SystemExit("Bundle changed. Check the diff, then run npm run bundle:mcp -- --update.")
    destination.parent.mkdir(exist_ok=True)
    destination.write_bytes(data)
    print(f"{destination.relative_to(ROOT)}  {len(data)} bytes  sha256 {checksum}")


if __name__ == "__main__":
    main()
