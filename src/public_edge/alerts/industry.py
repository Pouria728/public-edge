"""Which part of the economy moves a company, read from its official SEC industry code (SIC).

Only industries with a clear link to something the site measures are named. The rest get none,
because a guessed link would be worse than no link.
"""

GROUPS: dict[str, list[tuple[int, int]]] = {
    "oil": [(1311, 1311), (1381, 1389), (2911, 2911), (2990, 2990), (4610, 4610), (5171, 5172)],
    "gas": [(4922, 4924), (4932, 4932)],
    "gold": [(1040, 1040)],
    "metals": [(1000, 1000), (1090, 1090), (3330, 3350)],
    "food": [(100, 299), (2000, 2079), (5140, 5159)],
    "fertiliser": [(2870, 2879)],
    "ships": [(4400, 4499)],
    "airlines": [(4512, 4522)],
    "chips": [(3674, 3674)],
    "cars": [(3711, 3716), (5500, 5531)],
    "builders": [(1520, 1531)],
    "shops": [(5300, 5499), (5600, 5735), (5900, 5990)],
    "banks": [(6020, 6036)],
}


def group(sic: str) -> str | None:
    if not str(sic).isdigit():
        return None
    code = int(sic)
    return next((g for g, spans in GROUPS.items() if any(a <= code <= b for a, b in spans)), None)
