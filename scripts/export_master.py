import json
import os
import openpyxl

EXCEL_PATH = r"d:\planning\SRT POB MASTER FILE.xlsx"
OUT_PATH = os.path.join(os.path.dirname(__file__), "master_tyres.json")

wb = openpyxl.load_workbook(EXCEL_PATH, read_only=True, data_only=True)
ws = wb["ORDER BALANCE"]

items = []
for idx, row in enumerate(ws.iter_rows(min_row=8, max_col=7, values_only=True), start=8):
    pid, pid2, cat, wt, ct, com, tname = row[:7]
    if not tname:
        continue
    com_raw = "" if com is None else str(com).strip().upper()
    if com_raw.endswith("3"):
        com_raw = com_raw[:-1] + "2"
    items.append({
        "pid": "" if pid is None else str(pid).strip(),
        "pid2": "" if pid2 is None else str(pid2).strip(),
        "category": "" if cat is None else str(cat).strip(),
        "greenTyreWeight": float(wt) if isinstance(wt, (int, float)) else 0.0,
        "curingTime": "" if ct is None else str(ct).strip(),
        "comType": com_raw,
        "tyreName": str(tname).strip(),
        "rowOrder": idx - 7,
    })

wb.close()

with open(OUT_PATH, "w", encoding="utf-8") as f:
    json.dump(items, f, ensure_ascii=False)

print(f"Exported {len(items)} tyres to {OUT_PATH}")
