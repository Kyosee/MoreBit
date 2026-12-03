"""Create an AltStore Classic source from a published release and its actual IPA."""

import argparse
import json
import plistlib
import re
import subprocess
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path, PurePosixPath


def read_entitlements(executable):
    result = subprocess.run(
        ["codesign", "-d", "--entitlements", ":-", str(executable)],
        capture_output=True,
        check=False,
    )
    if result.returncode:
        if b"code object is not signed at all" in result.stderr:
            return set()
        raise ValueError("Could not inspect the IPA's code signing entitlements")
    if not result.stdout.strip():
        return set()
    return set(plistlib.loads(result.stdout)) - {
        "application-identifier",
        "com.apple.developer.team-identifier",
    }


def make_source(release, ipa, repository):
    if not re.fullmatch(r"[\w.-]+/[\w.-]+", repository):
        raise ValueError("Expected a GitHub owner/repository")
    if release["draft"] or release["prerelease"]:
        raise ValueError("Only published stable releases belong in this source")
    datetime.fromisoformat(release["published_at"].replace("Z", "+00:00"))
    tag = release["tag_name"]
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
        raise ValueError("Expected a stable vMAJOR.MINOR.PATCH release tag")
    website = f"https://github.com/{repository}"
    if release["html_url"] != f"{website}/releases/tag/{tag}":
        raise ValueError("Release does not belong to the requested repository")
    filename = f"MoreBit_{tag[1:]}_ios_unsigned.ipa"
    assets = [asset for asset in release["assets"] if asset["name"] == filename]
    if len(assets) != 1:
        raise ValueError("Expected exactly one published MoreBit IPA")
    asset = assets[0]
    download_url = f"{website}/releases/download/{tag}/{filename}"
    if asset["state"] != "uploaded" or asset["browser_download_url"] != download_url:
        raise ValueError("IPA must be a completed asset of this release")
    if not asset["size"] or asset["size"] != ipa.stat().st_size:
        raise ValueError("Downloaded IPA size does not match the release asset")

    entitlements, privacy = set(), {}
    with zipfile.ZipFile(ipa) as archive, tempfile.TemporaryDirectory() as temporary:
        main_plists = [
            name for name in archive.namelist()
            if re.fullmatch(r"Payload/[^/]+\.app/Info\.plist", name)
        ]
        if len(main_plists) != 1:
            raise ValueError("IPA must contain exactly one Payload/*.app/Info.plist")
        main = plistlib.loads(archive.read(main_plists[0]))
        app_directory = str(PurePosixPath(main_plists[0]).parent) + "/"
        extensions = [
            name for name in archive.namelist()
            if name.startswith(app_directory) and name.endswith(".appex/Info.plist")
        ]
        for name in [main_plists[0], *extensions]:
            info = plistlib.loads(archive.read(name))
            for key, value in info.items():
                if re.fullmatch(r"NS\w+UsageDescription", key):
                    if not isinstance(value, str):
                        raise ValueError(f"Privacy description must be text: {key}")
                    privacy.setdefault(key, value)
            executable_name = info["CFBundleExecutable"]
            if not isinstance(executable_name, str) or not executable_name or "/" in executable_name or "\\" in executable_name:
                raise ValueError("Invalid CFBundleExecutable")
            executable = Path(temporary) / "executable"
            executable.write_bytes(archive.read(str(PurePosixPath(name).parent / executable_name)))
            entitlements.update(read_entitlements(executable))

    if main["CFBundleIdentifier"] != "app.morebit.mobile":
        raise ValueError("IPA bundle identifier is not app.morebit.mobile")
    if main["CFBundleShortVersionString"] != tag[1:]:
        raise ValueError("IPA version does not match the release tag")
    for key in ("CFBundleVersion", "MinimumOSVersion"):
        if not isinstance(main[key], str) or not re.fullmatch(r"\d+(?:\.\d+)*", main[key]):
            raise ValueError(f"Invalid IPA version field: {key}")

    icon = f"https://raw.githubusercontent.com/{repository}/{tag}/apps/desktop/app-icon.png"
    return {
        "name": "余点 MoreBit",
        "subtitle": "个人账本 · 预算 · 资产 · 心愿",
        "description": "MoreBit 官方 AltStore Classic 订阅源，提供最新稳定版。",
        "sourceURL": f"{website}/releases/latest/download/altstore.json",
        "website": website,
        "iconURL": icon,
        "tintColor": "#344F80",
        "apps": [{
            "name": "余点 MoreBit",
            "bundleIdentifier": main["CFBundleIdentifier"],
            "developerName": repository.split("/")[0],
            "subtitle": "记录每一笔，让生活多一点余地",
            "localizedDescription": "记录收支，管理账户、预算、存款与投资，核对实际收益和还款，为心愿存钱。数据默认保存在本机，可选 WebDAV 同步与端到端加密。无需注册 MoreBit 账号。",
            "iconURL": icon,
            "tintColor": "#344F80",
            "category": "utilities",
            "versions": [{
                "version": main["CFBundleShortVersionString"],
                "buildVersion": main["CFBundleVersion"],
                "date": release["published_at"],
                "localizedDescription": release.get("body") or "",
                "downloadURL": download_url,
                "size": asset["size"],
                "minOSVersion": main["MinimumOSVersion"],
            }],
            "appPermissions": {
                "entitlements": sorted(entitlements),
                "privacy": privacy,
            },
        }],
        "news": [],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-json", type=Path, required=True)
    parser.add_argument("--ipa", type=Path, required=True)
    parser.add_argument("--repository", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    source = make_source(json.loads(args.release_json.read_text(encoding="utf-8")), args.ipa, args.repository)
    args.output.write_text(json.dumps(source, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
