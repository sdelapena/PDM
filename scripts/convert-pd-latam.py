"""One-off: converts "Justin_PD_Latam_report_11.20.26.xlsx" into prisma/import/pd-latam.json plus photos.

Usage: python3 -I scripts/convert-pd-latam.py <report.xlsx> <output dir, e.g. prisma/import>
The mapping rules were agreed with Justin before the import (see the commit that added this file).
"""
import datetime
import json
import os
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

import openpyxl
from openpyxl.utils import column_index_from_string as ci

TODAY = "2026-11-20"
SOURCE = "PD Latam report 11.20.26"
FACTORY = {"VAQUERAS": "Vaqueras", "DANTE": "Dante", "COBAN": "Cobán", "PERUGIA": "Perugia"}
DEFAULT_LB = {"Vaqueras": "Gerardo", "Dante": "Edna", "Cobán": "Gerardo", "Perugia": "Gerardo"}
# Column letters per sheet. None = section not present in that sheet.
LAYOUT = {
    "VAQUERAS": dict(status="A", designer="E", sample="G", sku="H", l1="I", l2="J",
                     p_qty="M", p_etd="O", p_price="P", p_com="Q",
                     g_sub="R", g_qty="S", g_etd="T", g_due="U", g_com="V", s_qty="W", s_etd="X", s_due="Y",
                     f_qty="AB", f_sizes="AC", f_etd="AD", f_due="AE", f_com="AF"),
    "DANTE": dict(status="A", designer="E", sample="G", sku="H", l1="I", l2="J",
                  p_qty="M", p_etd="O", p_price="P", p_com="Q",
                  g_sub="R", g_qty="S", g_etd="T", g_com="U", s_qty="V", s_etd="W", s_due="X",
                  f_qty="Y", f_sizes="Z", f_etd="AA", f_due="AB", f_com="AC", notes=["AD", "AE"]),
    "COBAN": dict(status="A", designer="E", sample="G", sku="I", l1="J",
                  extra=[("Style", "H"), ("Cobán's code", "K"), ("Midsole", "L")],
                  p_qty="O", p_etd="Q", p_com="R", p2="S", p2_etd="T", p_price="U", p_com2="V",
                  g_sub="W", g_qty="X", g_etd="Y", g_due="Z", g_com="AA", s_qty="AB", s_etd="AC", s_due="AD", specs="AE",
                  f_qty="AF", f_sizes="AG", f_etd="AH", f_due="AI", f_com="AJ",
                  lab_sub="AK", lab_qty="AL", lab_sizes="AM", lab_etd="AN", lab_due="AO", lab_labels="AP", lab_com="AQ"),
}
LAYOUT["PERUGIA"] = LAYOUT["VAQUERAS"]
# A 2nd prototype row is the same style as its first one.
SECOND_PROTO = {("VAQUERAS", "1911 CUTROO-1 2ND PROTO"): "1911 CUTROO-1",
                ("DANTE", "LDBY-12-ROSE-02"): "LDBY-12-ROSE", ("DANTE", "LDBY-12-BRONZE-02"): "LDBY-12-BRONZE",
                ("DANTE", "LDBY-12-COPPER-02"): "LDBY-12-COPPER"}
SHIPPED = re.compile(r"(?<!to be )\b(shipped|shippedn|delivered)\b", re.I)
FINISHED = re.compile(r"\bfinished\b", re.I)
PENDING_PRICE = re.compile(r"pending price|negociation|negotiation", re.I)


def clean(v):
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return re.sub(r"\s*\n\s*", " / ", str(v)).strip()


def as_date(v):
    """Real dates only: datetime cells or MM/DD/YYYY text. Text like 'Shipped oct/30' stays a comment."""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d") if v.year >= 2000 else None
    m = re.fullmatch(r"\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*", str(v or ""))
    return f"{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}" if m else None


def qty(v):
    if isinstance(v, (int, float)):
        return float(v)
    m = re.match(r"\s*(\d+(?:\.\d+)?)\s*(prs?|pairs?)?\s*$", str(v or ""), re.I)
    return float(m[1]) if m else None


def price(v):
    if isinstance(v, (int, float)):
        return round(float(v), 2)
    nums = re.findall(r"\d+(?:\.\d+)?", str(v or "").replace(",", ""))
    # Ranges like "$120.15-$116.30": the second value is the updated price.
    return round(float(nums[-1]), 2) if nums else None


def is_na(v):
    return clean(v).upper() == "N/A"


def designer_name(v):
    t = clean(v).split("/")[0].strip().title()
    return None if t in ("", "Tbd") else t


def photos_by_cell(path):
    """Maps (sheet name, cell) -> media file for Excel 'picture in cell' images."""
    z = zipfile.ZipFile(path)
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
          "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
          "rd": "http://schemas.microsoft.com/office/spreadsheetml/2017/richdata",
          "rv": "http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel",
          "pr": "http://schemas.openxmlformats.org/package/2006/relationships"}
    meta = ET.fromstring(z.read("xl/metadata.xml"))
    future = [bk.find(".//rd:rvb", ns).get("i") for bk in meta.find("m:futureMetadata", ns).findall("m:bk", ns)]
    value_meta = [int(bk.find("m:rc", ns).get("v")) for bk in meta.find("m:valueMetadata", ns).findall("m:bk", ns)]
    rvs = [int(rv.findall("rd:v", ns)[0].text) for rv in ET.fromstring(z.read("xl/richData/rdrichvalue.xml")).findall("rd:rv", ns)]
    rels = [r.get(f"{{{ns['r']}}}id") for r in ET.fromstring(z.read("xl/richData/richValueRel.xml")).findall("rv:rel", ns)]
    targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/richData/_rels/richValueRel.xml.rels")).findall("pr:Relationship", ns)}
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    wbrels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels")).findall("pr:Relationship", ns)}
    out = {}
    for sh in wb.find("m:sheets", ns).findall("m:sheet", ns):
        target = wbrels[sh.get(f"{{{ns['r']}}}id")].lstrip("/").replace("xl/", "")
        xml = ET.fromstring(z.read("xl/" + target))
        for c in xml.iter(f"{{{ns['m']}}}c"):
            vm = c.get("vm")
            if vm is None:
                continue
            rv_index = int(future[value_meta[int(vm) - 1]])
            media = targets[rels[rvs[rv_index]]].replace("../", "xl/")
            out[(sh.get("name").strip(), c.get("r"))] = media
    return z, out


def main(src, outdir):
    wb = openpyxl.load_workbook(src, data_only=True)
    z, pics = photos_by_cell(src)
    os.makedirs(os.path.join(outdir, "photos"), exist_ok=True)
    styles, by_key = [], {}

    for ws in wb.worksheets:
        sheet = ws.title.strip()
        L = LAYOUT[sheet]
        factory = FACTORY[sheet]
        # Project columns are merged across a project's rows: carry them down.
        carried = {}
        merged_top = {}
        for m in ws.merged_cells.ranges:
            for r in range(m.min_row, m.max_row + 1):
                for c in range(m.min_col, m.max_col + 1):
                    merged_top[(r, c)] = (m.min_row, m.min_col)

        def cell(r, col):
            if not col:
                return None
            c = ci(col)
            tr, tc = merged_top.get((r, c), (r, c))
            return ws.cell(tr, tc).value

        for r in range(3, min(ws.max_row, 500) + 1):
            sample = clean(cell(r, L["sample"]))
            if not sample:
                continue
            sku = clean(cell(r, L["sku"]))
            real_sku = sku if sku and sku.upper() not in ("TBD", "TBC") else ""
            base_sample = SECOND_PROTO.get((sheet, sample))
            is_second = base_sample is not None

            lines = []
            def note(label, *cols):
                vals = [clean(cell(r, c)) for c in cols if c]
                vals = [v for v in vals if v and v.upper() != "N/A"]
                if vals:
                    lines.append(f"{label}: " + " · ".join(vals))

            status_text = clean(cell(r, L["status"]))
            designer = designer_name(cell(r, L["designer"]))

            # Leather 1 -> Leather Vamp (steps 5, 10); Leather 2 -> Leather Shaft (steps 4, 11).
            sub = {}
            def leather(col, steps, label):
                v = clean(cell(r, col)) if col else ""
                if v and v.upper() != "N/A":
                    for s in steps:
                        sub.setdefault(s, {})["description"] = v[:40]
                    if len(v) > 40:
                        lines.append(f"{label} (full): {v}")
            leather(L.get("l1"), (5, 10), "Leather 1")
            leather(L.get("l2"), (4, 11), "Leather 2")
            for label, col in L.get("extra", []):
                note(label, col)

            # Prototype (step 6) and Proto Price (step 7).
            p_qty_raw = cell(r, L["p_qty"])
            p_text = " ".join(clean(cell(r, c)) for c in (L["p_etd"], L.get("p_com"), L.get("p2_etd"), L.get("p_com2")) if c)
            g_qty = qty(cell(r, L["g_qty"]))
            s_qty = qty(cell(r, L["s_qty"]))
            samples_requested = bool(g_qty or s_qty or as_date(cell(r, L["g_sub"])))
            proto = {}
            # proto_first_load: what the first import used, before Proto had Finished and Shipped.
            proto_first_load = None
            if is_na(p_qty_raw):
                proto["status"] = proto_first_load = "NA"
            elif samples_requested:
                proto["status"] = proto_first_load = "APPROVED"
            elif SHIPPED.search(p_text):
                proto["status"], proto_first_load = "SHIPPED", "APPROVED"
            elif (qty(p_qty_raw) or 0) > 0 or clean(cell(r, L["p_etd"])):
                proto["status"] = "FINISHED" if FINISHED.search(p_text) else "IN_PROGRESS"
                proto_first_load = "IN_PROGRESS"
            conf = as_date(cell(r, L.get("p2_etd"))) or as_date(cell(r, L["p_etd"]))
            if conf and proto:
                proto["confDate"] = conf
            if proto:
                sub[6] = proto
            note("Prototype qty / size", L["p_qty"], {"COBAN": "P"}.get(sheet, "N"))
            note("Prototype ETD", L["p_etd"])
            note("Prototype comments", L.get("p_com"))
            if L.get("p2"):
                note("2nd prototype", L["p2"], L["p2_etd"])
                note("Price comments", L["p_com2"])
            pr_raw = cell(r, L["p_price"])
            pr = price(pr_raw)
            if pr is not None:
                sub[7] = {"status": "SENT", "price": pr}
                if not isinstance(pr_raw, (int, float)):
                    lines.append(f"Price (report): {clean(pr_raw)}")
            elif PENDING_PRICE.search(clean(pr_raw) + " " + clean(cell(r, L.get("p_com")))):
                sub[7] = {"status": "CALCULATING"}
                note("Price", L["p_price"])

            # Go Bys (14) and Sales Samples (13).
            req = as_date(cell(r, L["g_sub"]))
            g_com = clean(cell(r, L.get("g_com")))
            for step, q, etd_col, due_col, label in ((14, g_qty, L["g_etd"], L.get("g_due"), "Go Bys"),
                                                     (13, s_qty, L["s_etd"], L.get("s_due"), "Sales Samples")):
                etd = cell(r, etd_col)
                if q:
                    # A "shipped" note in the Go Bys comments covers both kinds, unless it names the salesmen samples only.
                    ss_only = re.search(r"salesmen samples shipped", g_com, re.I)
                    shipped = SHIPPED.search(clean(etd)) or (SHIPPED.search(g_com) and (step == 13 or not ss_only))
                    d = {"status": "SENT" if shipped else "IN_PROCESS", "pairs": q}
                elif req:
                    d = {"status": "REQUESTED"}
                else:
                    d = None
                if d:
                    if req:
                        d["reqDate"] = req
                    if as_date(etd):
                        d["confDate"] = as_date(etd)
                    sub[step] = d
                note(f"{label} qty / ETD / due (USA)", {14: L["g_qty"], 13: L["s_qty"]}[step], etd_col, due_col)
            note("Go Bys & SS comments", L.get("g_com"))
            note("Specs", L.get("specs"))

            # Fit samples (25) and Lab samples (26, Cobán only).
            for step, qcol, etd_col, due_col, com_col, sub_col, extra_cols, label in (
                (25, L["f_qty"], L["f_etd"], L["f_due"], L["f_com"], None, [L["f_sizes"]], "Fit samples"),
                (26, L.get("lab_qty"), L.get("lab_etd"), L.get("lab_due"), L.get("lab_com"), L.get("lab_sub"), [L.get("lab_sizes"), L.get("lab_labels")], "Lab test samples"),
            ):
                if not qcol:
                    continue
                q = qty(cell(r, qcol))
                if q:
                    d = {"status": "SENT" if SHIPPED.search(clean(cell(r, com_col)) + " " + clean(cell(r, etd_col))) else "REQUESTED"}
                    if sub_col and as_date(cell(r, sub_col)):
                        d["reqDate"] = as_date(cell(r, sub_col))
                    if as_date(cell(r, etd_col)):
                        d["confDate"] = as_date(cell(r, etd_col))
                    sub[step] = d
                note(f"{label} qty / sizes / ETD / due", qcol, *extra_cols, etd_col, due_col)
                note(f"{label} comments", com_col)
            for col in L.get("notes", []):
                note("Notes", col)

            photo = pics.get((ws.title.strip(), f"F{r}"))
            row = {"sheet": sheet, "row": r, "factory": factory, "sample": sample, "sku": real_sku,
                   "project": re.sub(r"\s+", " ", clean(cell(r, "B"))), "protoFirstLoad": proto_first_load,
                   "lineBuilder": designer or DEFAULT_LB[factory], "designerRaw": clean(cell(r, L["designer"])),
                   "statusText": status_text, "subitems": sub, "lines": lines, "photo": photo}

            if is_second:
                key = (sheet, real_sku or base_sample)
                first = by_key.get(key)
                if first is None:
                    raise SystemExit(f"2nd prototype without first row: {sheet} {sample}")
                first["secondProto"] = row
                continue
            key = (sheet, real_sku or sample)
            if key in by_key:
                n = 2
                while (sheet, f"{key[1]}-{n}") in by_key:
                    n += 1
                key = (sheet, f"{key[1]}-{n}")
            row["pdNumber"] = key[1] + ("-PER" if sheet == "PERUGIA" else "")
            by_key[key] = row
            styles.append(row)

    out = []
    for s in styles:
        lines = [f"Imported from {SOURCE} ({s['factory']} tab, row {s['row']})."]
        if s["sku"]:
            lines.append(f"Sample#: {s['sample']}")
        if s["statusText"]:
            lines.append(f"Status (report): {s['statusText']}")
        if s["designerRaw"] and designer_name(s["designerRaw"]) != s["designerRaw"].title():
            lines.append(f"Designer (report): {s['designerRaw']}")
        lines += s["lines"]
        sub = s["subitems"]
        second = s.get("secondProto")
        if second:
            # The 2nd prototype is the current state of the Proto step; the first one stays as a record.
            lines.append(f"--- 1st prototype above. 2nd prototype ({second['sample']}, row {second['row']}) ---")
            lines.append(f"Status (report): {second['statusText']}" if second["statusText"] else "")
            lines += second["lines"]
            for step in (6, 7):
                if step in second["subitems"]:
                    sub[step] = second["subitems"][step]
            s["protoFirstLoad"] = second["protoFirstLoad"] or s["protoFirstLoad"]
            s["photo"] = s["photo"] or second["photo"]
        photo_file = None
        if s["photo"]:
            ext = os.path.splitext(s["photo"])[1]
            photo_file = f"{s['sheet'].lower()}-{s['row']}{ext}"
            with open(os.path.join(outdir, "photos", photo_file), "wb") as f:
                f.write(z.read(s["photo"]))
        out.append({"factory": s["factory"], "pdNumber": s["pdNumber"], "collection": s["project"], "lineBuilder": s["lineBuilder"],
                    "protoFirstLoad": s["protoFirstLoad"],
                    "photo": photo_file, "subitems": {str(k): v for k, v in sorted(sub.items())},
                    "discussion": "\n".join(x for x in lines if x)})
    with open(os.path.join(outdir, "pd-latam.json"), "w") as f:
        json.dump({"source": SOURCE, "today": TODAY, "styles": out}, f, ensure_ascii=False, indent=1)
    print(f"{len(out)} styles, {sum(1 for s in out if s['photo'])} with photo")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
