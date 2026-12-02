import copy
import plistlib
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from altstore_source import make_source, read_entitlements


class AltStoreSourceTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.ipa = Path(temporary.name) / "app.ipa"
        self.info = {
            "CFBundleIdentifier": "app.morebit.mobile",
            "CFBundleShortVersionString": "1.0.1",
            "CFBundleVersion": "10001",
            "CFBundleExecutable": "MoreBit",
            "MinimumOSVersion": "15.0",
            "NSCameraUsageDescription": "扫描凭证",
        }
        self.release = {
            "draft": False,
            "prerelease": False,
            "tag_name": "v1.0.1",
            "published_at": "2026-12-02T05:57:00Z",
            "html_url": "https://github.com/Kyosee/MoreBit/releases/tag/v1.0.1",
            "body": "更新说明",
            "assets": [{
                "name": "MoreBit_1.0.1_ios_unsigned.ipa",
                "state": "uploaded",
                "browser_download_url": "https://github.com/Kyosee/MoreBit/releases/download/v1.0.1/MoreBit_1.0.1_ios_unsigned.ipa",
                "size": 0,
            }],
        }
        self.write_ipa()

    def write_ipa(self, extension=False, executable=True):
        with zipfile.ZipFile(self.ipa, "w") as archive:
            archive.writestr("Payload/MoreBit.app/Info.plist", plistlib.dumps(self.info, fmt=plistlib.FMT_BINARY))
            if executable:
                archive.writestr("Payload/MoreBit.app/MoreBit", b"main")
            if extension:
                archive.writestr("Payload/MoreBit.app/PlugIns/Share.appex/Info.plist", plistlib.dumps({
                    "CFBundleExecutable": "Share",
                    "NSPhotoLibraryUsageDescription": "导入凭证",
                }))
                archive.writestr("Payload/MoreBit.app/PlugIns/Share.appex/Share", b"extension")
        self.release["assets"][0]["size"] = self.ipa.stat().st_size

    @patch("altstore_source.subprocess.run")
    def test_source_uses_actual_ipa_and_all_bundle_permissions(self, codesign):
        self.write_ipa(extension=True)
        codesign.side_effect = [
            subprocess.CompletedProcess([], 0, plistlib.dumps({
                "application-identifier": "TEAM.app.morebit.mobile",
                "com.apple.developer.team-identifier": "TEAM",
                "com.apple.security.application-groups": ["group.morebit"],
            }), b""),
            subprocess.CompletedProcess([], 0, plistlib.dumps({"com.apple.developer.siri": True}), b""),
        ]
        source = make_source(self.release, self.ipa, "Kyosee/MoreBit")
        app = source["apps"][0]
        version = app["versions"][0]
        self.assertEqual(source["sourceURL"], "https://github.com/Kyosee/MoreBit/releases/latest/download/altstore.json")
        self.assertIn("/v1.0.1/", app["iconURL"])
        self.assertEqual(app["bundleIdentifier"], self.info["CFBundleIdentifier"])
        self.assertEqual(version, {
            "version": "1.0.1", "buildVersion": "10001", "minOSVersion": "15.0",
            "date": self.release["published_at"], "localizedDescription": "更新说明",
            "downloadURL": self.release["assets"][0]["browser_download_url"],
            "size": self.ipa.stat().st_size,
        })
        self.assertEqual(app["appPermissions"], {
            "entitlements": ["com.apple.developer.siri", "com.apple.security.application-groups"],
            "privacy": {"NSCameraUsageDescription": "扫描凭证", "NSPhotoLibraryUsageDescription": "导入凭证"},
        })

    @patch("altstore_source.read_entitlements", return_value=set())
    def test_rejects_wrong_app_or_version(self, _):
        for key, value in [("CFBundleIdentifier", "another.app"), ("CFBundleShortVersionString", "2.0.0"), ("CFBundleVersion", ""), ("MinimumOSVersion", "")]:
            with self.subTest(key=key):
                original = self.info[key]
                self.info[key] = value
                self.write_ipa()
                with self.assertRaises(ValueError):
                    make_source(self.release, self.ipa, "Kyosee/MoreBit")
                self.info[key] = original

    @patch("altstore_source.read_entitlements", return_value=set())
    def test_rejects_unpublished_or_mismatched_assets(self, _):
        for field, value in [("draft", True), ("prerelease", True), ("tag_name", "v1.0.1-beta"), ("assets", []), ("html_url", "https://github.com/other/repo/releases/tag/v1.0.1")]:
            with self.subTest(field=field):
                release = copy.deepcopy(self.release)
                release[field] = value
                with self.assertRaises(ValueError):
                    make_source(release, self.ipa, "Kyosee/MoreBit")
        for field, value in [("size", 1), ("state", "new"), ("browser_download_url", "https://example.com/app.ipa")]:
            with self.subTest(asset_field=field):
                release = copy.deepcopy(self.release)
                release["assets"][0][field] = value
                with self.assertRaises(ValueError):
                    make_source(release, self.ipa, "Kyosee/MoreBit")

    def test_rejects_missing_bundle_or_executable(self):
        self.write_ipa(executable=False)
        with self.assertRaises(KeyError):
            make_source(self.release, self.ipa, "Kyosee/MoreBit")
        with zipfile.ZipFile(self.ipa, "w") as archive:
            archive.writestr("Info.plist", plistlib.dumps(self.info))
        self.release["assets"][0]["size"] = self.ipa.stat().st_size
        with self.assertRaisesRegex(ValueError, "Payload"):
            make_source(self.release, self.ipa, "Kyosee/MoreBit")

    @patch("altstore_source.subprocess.run")
    def test_unsigned_is_allowed_but_inspection_failure_is_not(self, codesign):
        codesign.return_value = subprocess.CompletedProcess([], 1, b"", b"code object is not signed at all")
        self.assertEqual(read_entitlements("app"), set())
        codesign.return_value = subprocess.CompletedProcess([], 0, b"", b"")
        self.assertEqual(read_entitlements("app"), set())
        codesign.return_value = subprocess.CompletedProcess([], 1, b"", b"invalid object")
        with self.assertRaises(ValueError):
            read_entitlements("app")


if __name__ == "__main__":
    unittest.main()
