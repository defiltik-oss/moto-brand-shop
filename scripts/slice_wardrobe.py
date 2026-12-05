"""Slice ordered transparent artwork into web-ready PNG sprites (requires Pillow)."""
import argparse
import json
import re
from pathlib import Path

from PIL import Image


def slice_sheet(path, output, ids, columns, rows, max_size):
    if len(ids) != columns * rows or len(set(ids)) != len(ids):
        raise ValueError(f"{path.name}: expected {columns * rows} distinct IDs")
    if any(not re.fullmatch(r"[a-z0-9-]+", name) for name in ids):
        raise ValueError(f"{path.name}: IDs must be lowercase letters, digits or dashes")
    with Image.open(path) as source:
        sheet = source.convert("RGBA")
    if sheet.getchannel("A").getextrema()[0] != 0:
        raise ValueError(f"{path.name}: expected transparent gutters")
    sprites = []
    for index, name in enumerate(ids):
        row, column = divmod(index, columns)
        tile = sheet.crop((
            column * sheet.width // columns, row * sheet.height // rows,
            (column + 1) * sheet.width // columns, (row + 1) * sheet.height // rows,
        ))
        bounds = tile.getchannel("A").point(lambda alpha: 255 if alpha >= 24 else 0).getbbox()
        if not bounds:
            raise ValueError(f"{path.name}: empty cell {index + 1} ({name})")
        tile = tile.crop(bounds)
        tile.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
        sprites.append((name, tile))
        if (path.stem == "gear" and row == 1) or name in {"driving", "armored"}:
            for side, x1, x2 in (("left", 0, tile.width // 2), ("right", tile.width // 2, tile.width)):
                hand = tile.crop((x1, 0, x2, tile.height))
                sprites.append((f"{name}-{side}", hand.crop(hand.getbbox())))
    output.mkdir(parents=True, exist_ok=True)
    for name, tile in sprites:
        tile.save(output / f"{name}.png", optimize=True)


def main():
    project = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=project / "assets/wardrobe")
    parser.add_argument("--output", type=Path, default=project / "public/images/wardrobe")
    parser.add_argument("--columns", type=int, default=4)
    parser.add_argument("--rows", type=int, default=2)
    parser.add_argument("--max-size", type=int, default=320)
    args = parser.parse_args()
    if min(args.columns, args.rows, args.max_size) < 1:
        parser.error("grid dimensions and max size must be positive")
    sheets = json.loads((args.source / "sheets.json").read_text(encoding="utf-8-sig"))
    for category, ids in sheets.items():
        if not re.fullmatch(r"[a-z0-9-]+", category):
            raise ValueError(f"Invalid sheet category: {category}")
        slice_sheet(args.source / f"{category}.png", args.output / category, ids,
                    args.columns, args.rows, args.max_size)


if __name__ == "__main__":
    main()
