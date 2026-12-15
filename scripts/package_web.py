"""Create a static-only Amplify upload from the ResearchOS frontend."""
import re
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

WEB = Path(__file__).resolve().parents[1] / "apps/researchos-web"


def package(destination):
    html = (WEB / "index.html").read_text(encoding="utf-8")
    paths = {"index.html", "style.css"}
    paths.update(re.findall(r'<script src="([^"?]+)', html))
    paths.update(p.relative_to(WEB).as_posix() for p in (WEB / "fonts").iterdir()
                 if p.suffix in {".woff2", ".txt"})
    for name in paths:
        path = WEB / name
        if (not re.fullmatch(r'(?:index\.html|style\.css|[\w.-]+\.js|fonts/[\w.-]+\.(?:woff2|txt))', name)
                or not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(WEB)):
            raise ValueError(f"Missing or invalid web asset: {name}")
    with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
        for name in sorted(paths):
            archive.write(WEB / name, name)
    with ZipFile(destination) as archive:
        if archive.testzip() is not None:
            raise ValueError("Invalid deployment archive")
    print(f"Packaged {len(paths)} web assets into {destination}")


if __name__ == "__main__":
    package(sys.argv[1])
