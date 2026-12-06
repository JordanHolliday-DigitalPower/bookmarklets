"""Build standalone bookmark URLs for tracked JavaScript sources."""
from pathlib import Path
import subprocess
from urllib.parse import quote

root = Path(__file__).resolve().parents[1]
output = root / "bookmarklet-urls"
tracked = subprocess.check_output(["git", "ls-files", "-z", "--", "*.js"], cwd=root)
expected = set()

for name in tracked.decode("utf-8").split("\0"):
    if not name or name.startswith((".github/", "tools/", "bookmarklet-urls/")):
        continue
    source = root / name
    if not source.is_file():
        continue
    # Keep line breaks inside the URL encoding so line comments and strings survive.
    code = source.read_text(encoding="utf-8-sig")
    url = "javascript:" + quote("void (function(){\n" + code + "\n})();", safe="")
    target = (output / name).with_suffix(".bookmarklet.txt")
    expected.add(target)
    content = (url + "\n").encode("ascii")
    if target.is_file() and target.read_bytes() == content:
        continue
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    print("Updated", target.relative_to(root))

for target in output.rglob("*.bookmarklet.txt"):
    if target not in expected:
        target.unlink()
        print("Removed", target.relative_to(root))
