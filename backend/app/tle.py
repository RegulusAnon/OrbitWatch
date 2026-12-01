"""Strict, bounded parser for standard NORAD 2LE/3LE text blocks."""
from __future__ import annotations

from dataclasses import dataclass


class TLEError(ValueError):
    """An input line is malformed, mismatched or fails its checksum."""


@dataclass(frozen=True)
class TLE:
    name: str
    norad_id: int
    line1: str
    line2: str


def _checksum(line: str) -> int:
    return sum(int(c) for c in line[:68] if c.isdigit()) + line[:68].count("-")


def _validate_pair(a: str, b: str) -> int:
    if len(a) < 69 or len(b) < 69 or not a.startswith("1 ") or not b.startswith("2 "):
        raise TLEError("Expected two 69-character TLE lines beginning with '1 ' and '2 '")
    for line in (a, b):
        if not line[68].isdigit() or _checksum(line) % 10 != int(line[68]):
            raise TLEError("Invalid TLE checksum")
    if a[2:7] != b[2:7]:
        raise TLEError("TLE line 1 and line 2 have different NORAD IDs")
    field = a[2:7]
    try:
        if field.isdigit():
            return int(field)
        # Alpha-5: initial letter denotes multiples of 10000; I and O omitted.
        alphabet = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ"
        if field[0] not in alphabet[10:] or not field[1:].isdigit():
            raise ValueError("Invalid Alpha-5 catalog ID")
        return alphabet.index(field[0]) * 10000 + int(field[1:])
    except ValueError as ex:
        raise TLEError("Invalid NORAD catalog number") from ex


def parse_tle(text: str, max_pairs: int = 500) -> list[TLE]:
    if len(text.encode("utf-8")) > 1_000_000:
        raise TLEError("TLE payload exceeds 1 MB")
    rows = [x.strip() for x in text.splitlines() if x.strip() and not x.lstrip().startswith("#")]
    records: list[TLE] = []
    i = 0
    while i < len(rows):
        if rows[i].startswith("0 "):
            name, i = rows[i][2:].strip(), i + 1
        elif rows[i].startswith("1 "):
            name = ""
        else:
            name, i = rows[i].strip(), i + 1
        if i + 1 >= len(rows):
            raise TLEError("Incomplete TLE block: missing line 1 or 2")
        a, b = rows[i], rows[i + 1]
        norad = _validate_pair(a, b)
        records.append(TLE(name=name or f"NORAD {norad}", norad_id=norad, line1=a, line2=b))
        i += 2
        if len(records) > max_pairs:
            raise TLEError(f"No more than {max_pairs} TLE pairs per import")
    if not records:
        raise TLEError("No TLE sets were found")
    return records
