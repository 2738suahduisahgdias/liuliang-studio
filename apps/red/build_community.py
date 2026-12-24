"""Build the redistributable community ZIP and its companion files."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile
import argparse
import shutil

ROOT = Path(__file__).resolve().parent
TITLE = "刘量 · AI 市场调研工作台（免费版）"
GUIDES = ("安装指南.md", "注意事项.md", "给Agent的安装提示词.txt")
PLUGIN = tuple("extension/" + name for name in (
    "manifest.json", "broker.js", "read.js", "search-data.js", "popup.html", "popup.js"))
PROGRAM = ("examples/index.html", "examples/red.json", "LICENSE", "xhs.py", "SKILL.md", "agents/openai.yaml", "安装并启动.command",
           "web/index.html", "web/app.js", "web/style.css", "web/media/03-draft.png",
           "web/media/goodpace-home.jpg", "web/media/wechat.jpg", "web/media/radar-tour.mp4")
ARCHIVE = TITLE + "-完整安装包.zip"


def publish(destination):
    destination.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination) as tmp:
        stage = Path(tmp)
        files = PROGRAM + PLUGIN + GUIDES
        with ZipFile(stage / ARCHIVE, "w", compression=ZIP_DEFLATED) as archive:
            for name in files:
                archive.write(ROOT / name, TITLE + "/" + name)
        with ZipFile(stage / ARCHIVE) as archive:
            if archive.testzip() is not None:
                raise ValueError("安装包完整性检查失败")
        for name in PLUGIN + GUIDES + ("LICENSE",):
            path = stage / name
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, path)
            dest = destination / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            path.replace(dest)
        (stage / ARCHIVE).replace(destination / ARCHIVE)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("destination", type=Path, help="社区版发布目录")
    publish(cli.parse_args().destination)
