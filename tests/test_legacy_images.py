import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image

spec = importlib.util.spec_from_file_location("legacy_images", Path(__file__).resolve().parents[1] / "scripts/download-legacy-images.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class LegacyImageTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.folder = Path(self.temp.name)
        self.entry = {"sku": "00123", "position": 1, "planned_path": "00123/00123_01.webp",
                      "source_url": "https://akn-enza.a-cdn.akinoncloud.com/a.png"}
        buf = io.BytesIO()
        Image.new("RGBA", (2100, 1000), (255, 0, 0, 128)).save(buf, format="PNG")
        self.raw = buf.getvalue()

    def tearDown(self):
        self.temp.cleanup()

    def test_conversion_preserves_aspect_and_alpha(self):
        result, extension, width, height = module.convert_image(self.raw)
        self.assertEqual(extension, "png")
        self.assertEqual(width, 2000)
        self.assertAlmostEqual(height / width, 1000 / 2100, places=3)
        with Image.open(io.BytesIO(result)) as image:
            self.assertEqual(image.format, "WEBP")
            self.assertEqual(image.mode, "RGBA")

    def test_resume_and_corruption_recovery(self):
        with patch.object(module, "fetch_image", return_value=self.raw) as fetch:
            self.assertEqual(module.process_entry(self.folder, self.entry, "hash", set())[0], "downloaded")
            self.assertEqual(module.process_entry(self.folder, self.entry, "hash", set())[0], "reused")
            self.assertEqual(fetch.call_count, 1)
            (self.folder / "images" / self.entry["planned_path"]).write_bytes(b"bad")
            self.assertEqual(module.process_entry(self.folder, self.entry, "hash", set())[0], "downloaded")
            self.assertEqual(fetch.call_count, 2)

    def test_manifest_integrity_and_path_validation(self):
        def write(entry):
            raw = json.dumps({"entries": [entry], "issues": []}).encode()
            (self.folder / "image-manifest.json").write_bytes(raw)
            (self.folder / "migration-report.json").write_text(json.dumps({
                "sha256": {"image-manifest.json": module.sha(raw)}, "image_entries": 1}))
        write(self.entry)
        self.assertEqual(module.load_manifest(self.folder)[0], [self.entry])
        (self.folder / "image-manifest.json").write_bytes(b"changed")
        with self.assertRaises(ValueError):
            module.load_manifest(self.folder)
        write({**self.entry, "planned_path": "../bad.webp"})
        with self.assertRaises(ValueError):
            module.load_manifest(self.folder)

    def test_host_restrictions(self):
        with self.assertRaises(ValueError):
            module.source_host("http://example.com/image.jpg")
        with self.assertRaises(ValueError):
            module.fetch_image("https://example.com/image.jpg", {module.DEFAULT_HOST})

if __name__ == "__main__":
    unittest.main()
