"""Package-level PowerPoint merge.

python-pptx has no API for copying slides between presentations, and naive
shape copying loses layouts, masters, themes, charts and media. This module
merges at the OPC (package) level instead: each slide is imported together
with everything it references (layout -> master -> theme, images, media,
charts, embedded workbooks, SmartArt parts, ...). Masters of every source deck
are registered in the destination, so slides keep their original design.

Not imported: speaker-notes *parts* (notes text is re-created on the new
slide instead, because a package may only have one notes master) and
comments (their authors live at presentation level).
"""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Callable

from pptx import Presentation
from pptx.opc.constants import RELATIONSHIP_TARGET_MODE as RTM
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.opc.package import Part, PartFactory, _Relationship
from pptx.opc.packuri import PackURI
from pptx.oxml.ns import qn

SKIP_RELTYPES = {
    RT.NOTES_SLIDE,
    RT.COMMENTS,
    RT.COMMENT_AUTHORS,
    "http://schemas.microsoft.com/office/2018/10/relationships/comments",
    "http://schemas.microsoft.com/office/2018/10/relationships/authors",
}

_NUM_RE = re.compile(r"^(.*?)(\d*)(\.[A-Za-z0-9]+)$")


class _PartnameAllocator:
    def __init__(self, existing: set[str]) -> None:
        self.used = {p.lower() for p in existing}

    def allocate(self, src_partname: str) -> PackURI:
        m = _NUM_RE.match(src_partname)
        if m:
            base, _, ext = m.groups()
        else:  # no extension
            base, ext = src_partname, ""
        n = 1
        while True:
            candidate = f"{base}{n}{ext}"
            if candidate.lower() not in self.used:
                self.used.add(candidate.lower())
                return PackURI(candidate)
            n += 1


class _Importer:
    def __init__(self, dest_package, allocator: _PartnameAllocator) -> None:
        self.dest_package = dest_package
        self.alloc = allocator
        self.memo: dict[int, Part] = {}

    def import_part(self, src: Part) -> Part:
        key = id(src)
        if key in self.memo:
            return self.memo[key]
        partname = self.alloc.allocate(str(src.partname))
        new = PartFactory(partname, src.content_type, self.dest_package, src.blob)
        self.memo[key] = new
        for rId, rel in src.rels.items():
            if rel.reltype in SKIP_RELTYPES:
                continue
            if rel.is_external:
                target: Part | str = rel.target_ref
                mode = RTM.EXTERNAL
            else:
                target = self.import_part(rel.target_part)
                mode = RTM.INTERNAL
            new.rels._rels[rId] = _Relationship(new.rels._base_uri, rId, rel.reltype, mode, target)
        return new


def _max_master_layout_id(prs) -> int:
    ids = [2147483647]
    pres_el = prs.part._element
    lst = pres_el.find(qn("p:sldMasterIdLst"))
    if lst is not None:
        ids += [int(e.get("id")) for e in lst.findall(qn("p:sldMasterId"))]
    for master in prs.slide_masters:
        layout_lst = master._element.find(qn("p:sldLayoutIdLst"))
        if layout_lst is not None:
            ids += [int(e.get("id")) for e in layout_lst.findall(qn("p:sldLayoutId"))]
    return max(ids)


def _register_master(prs, master_part: Part, next_id: int) -> int:
    """Add master to presentation sldMasterIdLst; renumber its layout ids."""
    pres_part = prs.part
    rId = pres_part.relate_to(master_part, RT.SLIDE_MASTER)
    pres_el = pres_part._element
    lst = pres_el.find(qn("p:sldMasterIdLst"))
    if lst is None:  # pragma: no cover - every valid deck has one
        lst = pres_el.makeelement(qn("p:sldMasterIdLst"), {})
        pres_el.insert(0, lst)
    next_id += 1
    el = lst.makeelement(qn("p:sldMasterId"), {"id": str(next_id), qn("r:id"): rId})
    lst.append(el)
    layout_lst = master_part._element.find(qn("p:sldLayoutIdLst"))
    if layout_lst is not None:
        for layout_el in layout_lst.findall(qn("p:sldLayoutId")):
            next_id += 1
            layout_el.set("id", str(next_id))
    return next_id


def _notes_text(slide) -> str:
    try:
        if slide.has_notes_slide:
            return slide.notes_slide.notes_text_frame.text or ""
    except Exception:  # noqa: BLE001
        return ""
    return ""


def merge_presentations(
    paths: list[Path], output: Path, report: Callable[[int, int, str], None] | None = None
) -> dict:
    """Merge presentations in order. Returns stats."""
    dest = Presentation(str(paths[0]))
    dest_pkg = dest.part.package
    allocator = _PartnameAllocator({str(p.partname) for p in dest_pkg.iter_parts()})
    next_id = _max_master_layout_id(dest)
    size_mismatch = False
    dest_w, dest_h = dest.slide_width, dest.slide_height
    total_slides = len(dest.slides)
    if report:
        report(1, len(paths), "Added slides from presentation 1")

    for idx, path in enumerate(paths[1:], start=2):
        src = Presentation(str(path))
        if (src.slide_width, src.slide_height) != (dest_w, dest_h):
            size_mismatch = True
        importer = _Importer(dest_pkg, allocator)
        src_masters = {id(m.part) for m in src.slide_masters}
        for slide in src.slides:
            new_part = importer.import_part(slide.part)
            rId = dest.part.relate_to(new_part, RT.SLIDE)
            dest.slides._sldIdLst._add_sldId(id=dest.slides._next_id, rId=rId) if False else _append_sld_id(dest, rId)
            notes = _notes_text(slide)
            if notes.strip():
                dest_slide = dest.slides[-1]
                dest_slide.notes_slide.notes_text_frame.text = notes
            total_slides += 1
        # Register every imported master (used by at least one imported slide).
        for src_key, new_part in list(importer.memo.items()):
            if src_key in src_masters:
                next_id = _register_master(dest, new_part, next_id)
        if report:
            report(idx, len(paths), f"Added slides from presentation {idx}")

    dest.save(str(output))
    return {"slides": total_slides, "slide_size_mismatch": size_mismatch}


def _append_sld_id(prs, rId: str) -> None:
    sld_id_lst = prs.slides._sldIdLst
    ids = [int(s.get("id")) for s in sld_id_lst.findall(qn("p:sldId"))]
    new_id = max(ids + [255]) + 1
    el = sld_id_lst.makeelement(qn("p:sldId"), {"id": str(new_id), qn("r:id"): rId})
    sld_id_lst.append(el)


__all__ = ["merge_presentations", "copy"]
