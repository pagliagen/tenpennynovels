#!/usr/bin/env python3
"""Aggiunge il filtro «solo Cloudflare» al blocco 443 dei vhost passati. Si può rilanciare.

Non va sui domini che non passano da Cloudflare (tenpennynovels.it, Keeper): li spegnerebbe.
"""
import pathlib
import re
import sys

INCLUDE = "snippets/tenpenny-only-cloudflare.conf"


def add(text: str) -> str:
    lines = text.split("\n")
    depth, start, blocks = 0, None, []
    for i, line in enumerate(lines):
        code = line.split("#")[0]
        if depth == 0 and re.match(r"\s*server\s*\{", code):
            start = i
        depth += code.count("{") - code.count("}")
        if start is not None and depth == 0:
            blocks.append((start, i))
            start = None
    # dal fondo, così gli indici dei blocchi precedenti restano validi
    for a, b in reversed(blocks):
        block = lines[a : b + 1]
        if not any(re.match(r"\s*listen\s+(\[::\]:)?443\b", l) for l in block) or any(INCLUDE in l for l in block):
            continue
        at = next(i for i in range(a, b + 1) if re.match(r"\s*server_name\s", lines[i]))
        lines.insert(at + 1, f"    include {INCLUDE};")
    return "\n".join(lines)


for name in sys.argv[1:]:
    path = pathlib.Path(name).resolve()
    path.write_text(add(path.read_text()))
