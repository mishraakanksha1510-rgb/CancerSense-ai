"""Experimental image research module: validation, preprocessing, no prediction, no storage."""

import base64
import io

import numpy as np
import pytest
from PIL import Image

from app.services import image_research as ir


def _img_bytes(fmt="PNG", size=(300, 200), mode="RGB", exif=False) -> bytes:
    # Generated test fixtures only (gradients); never used as or presented as medical images.
    arr = np.linspace(0, 255, size[0] * size[1] * (3 if mode == "RGB" else 1), dtype=np.uint8)
    img = Image.frombytes(mode, size, arr.tobytes())
    buf = io.BytesIO()
    kwargs = {}
    if exif:
        ex = Image.Exif()
        ex[0x010E] = "patient-name-should-be-removed"   # ImageDescription tag
        kwargs["exif"] = ex.tobytes()
    img.save(buf, format=fmt, **kwargs)
    return buf.getvalue()


@pytest.mark.parametrize("fmt", ["PNG", "JPEG"])
def test_valid_image_is_preprocessed_without_prediction(fmt):
    r = ir.analyse_upload(_img_bytes(fmt))
    assert r["model_available"] is False and r["prediction"] is None and r["stored"] is False
    assert r["original"]["format"] == fmt and r["original"]["width"] == 300
    assert r["preprocessing"]["output_shape"] == [224, 224]
    prev = Image.open(io.BytesIO(base64.b64decode(r["preview_png_base64"])))
    assert prev.size == (224, 224) and prev.mode == "L"
    assert 0 <= r["preprocessing"]["intensity"]["min"] <= r["preprocessing"]["intensity"]["max"] <= 1


def test_metadata_is_removed_from_preview():
    raw = _img_bytes("JPEG", exif=True)
    assert b"patient-name-should-be-removed" in raw
    r = ir.analyse_upload(raw)
    prev = base64.b64decode(r["preview_png_base64"])
    assert b"patient-name-should-be-removed" not in prev
    assert not Image.open(io.BytesIO(prev)).getexif()


@pytest.mark.parametrize("data,code", [
    (b"", "empty"),
    (b"just some text pretending to be an image", "unsupported_type"),
    (b"GIF89a" + b"\x00" * 100, "unsupported_type"),
])
def test_rejects_non_images(data, code):
    with pytest.raises(ir.ImageValidationError) as e:
        ir.analyse_upload(data)
    assert e.value.code == code


def test_rejects_truncated_image():
    data = _img_bytes("PNG")
    with pytest.raises(ir.ImageValidationError) as e:
        ir.analyse_upload(data[: len(data) // 2])
    assert e.value.code == "corrupt"


def test_rejects_tiny_image():
    with pytest.raises(ir.ImageValidationError) as e:
        ir.analyse_upload(_img_bytes(size=(10, 10)))
    assert e.value.code == "bad_dimensions"


def test_rejects_oversized_file():
    with pytest.raises(ir.ImageValidationError) as e:
        ir.analyse_upload(b"\x89PNG\r\n\x1a\n" + b"\x00" * (ir.MAX_BYTES + 1))
    assert e.value.code == "too_large"


def test_api_endpoints(client):
    s = client.get("/image-research/status").json()
    assert s["model_available"] is False and s["stores_images"] is False
    ok = client.post("/image-research/preprocess", files={"file": ("x.png", _img_bytes(), "image/png")})
    assert ok.status_code == 200 and ok.json()["prediction"] is None
    bad = client.post("/image-research/preprocess", files={"file": ("x.png", b"not an image", "image/png")})
    assert bad.status_code == 422 and bad.json()["details"][0]["type"] == "unsupported_type"
    big = client.post("/image-research/preprocess",
                      files={"file": ("x.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * (ir.MAX_BYTES + 10), "image/png")})
    assert big.status_code == 413


def test_dataset_folder_requires_license(tmp_path):
    for c in ("class_a", "class_b"):
        (tmp_path / c).mkdir()
        (tmp_path / c / "1.png").write_bytes(_img_bytes())
    with pytest.raises(ir.ImageValidationError) as e:
        ir.validate_dataset_folder(tmp_path)
    assert e.value.code == "no_license"
    (tmp_path / "LICENSE.txt").write_text("test license")
    (tmp_path / "class_b" / "broken.png").write_bytes(b"\x89PNG\r\n\x1a\nbroken")
    m = ir.validate_dataset_folder(tmp_path)
    assert m["classes"] == ["class_a", "class_b"] and m["ready_for_training"] is False
    assert m["invalid_files"] == [{"file": "class_b/broken.png", "problem": "corrupt"}]
