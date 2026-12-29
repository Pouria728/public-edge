"""Do README and the GitHub "About" text still give the real number of tests and workflows?

python .github/count_tests.py           compare, and fail when a number is wrong
python .github/count_tests.py --write   put the real numbers into README.md

Needs this package with [dev], `npm ci` in web/, and dbt (its path in DBT if it is not on the PATH).
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).parents[1]
README = ROOT / "README.md"
REPO = os.environ.get("GITHUB_REPOSITORY", "Pouria728/public-edge")


def run(folder: str, *command: str, **env: str) -> str:
    program = shutil.which(command[0]) or command[0]
    done = subprocess.run(
        [program, *command[1:]],
        cwd=ROOT / folder,
        env=os.environ | env,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if done.returncode:
        sys.exit(f"{' '.join(command)} failed:\n{done.stdout[-2000:]}{done.stderr[-2000:]}")
    return done.stdout


def number(pattern: str, text: str) -> int:
    found = re.search(pattern, text)
    if not found or not int(found[1]):
        sys.exit(f"No count found with {pattern!r} in:\n{text[-500:]}")
    return int(found[1])


def python_tests() -> int:
    out = run(".", sys.executable, "-m", "pytest", "--collect-only", "-q")
    return number(r"(\d+) tests? collected", out)


def logic_tests() -> int:
    # Really run: `vitest list` counts a test inside a loop only once.
    with tempfile.TemporaryDirectory() as folder:
        out = Path(folder) / "vitest.json"
        run("web", "npx", "vitest", "run", "src", "--reporter=json", f"--outputFile={out}")
        return json.loads(out.read_text(encoding="utf-8"))["numTotalTests"]


def browser_tests() -> int:
    return number(r"Total: (\d+) tests?", run("web", "npx", "playwright", "test", "--list"))


def data_tests() -> int:
    dbt = os.environ.get("DBT", "dbt")
    out = run("warehouse", dbt, "--quiet", "ls", "--resource-type", "test", DBT_PROFILES_DIR=".")
    return len([line for line in out.splitlines() if line.startswith("public_edge.")])


def about() -> str:
    request = urllib.request.Request(f"https://api.github.com/repos/{REPO}")
    if token := os.environ.get("GITHUB_TOKEN"):
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=30) as answer:
        return json.load(answer)["description"] or ""


def main() -> None:
    with ThreadPoolExecutor() as pool:
        jobs = [pool.submit(f) for f in (python_tests, logic_tests, browser_tests, data_tests)]
        python, logic, browser, data = (job.result() for job in jobs)
    web, total = logic + browser, python + logic + browser + data
    flows = len(list((ROOT / ".github/workflows").glob("*.yml")))
    print(
        f"{total} tests: {python} Python, {logic} + {browser} web, {data} data. {flows} workflows."
    )

    # Every place in README that names one of these numbers. A place that is gone is an error too.
    places = [
        (r"\| 3\.3 million \| (\d+) \| (\d+) \|", (total, flows)),
        (r"automated tests \((\d+) Python, (\d+) web, (\d+) data\)", (python, web, data)),
        (r"\{(\d+) data tests\}", (data,)),
        (r"checked by (\d+) tests", (data,)),
    ]
    text, wrong = README.read_text(encoding="utf-8"), []
    for pattern, real in places:
        found = re.search(pattern, text)
        if not found:
            sys.exit(f"README.md no longer has the sentence {pattern!r}. Change it here too.")
        if tuple(map(int, found.groups())) != real:
            wrong.append(f"README.md says {found[0]!r}, the real numbers are {real}")
            for i in range(len(real), 0, -1):
                text = text[: found.start(i)] + str(real[i - 1]) + text[found.end(i) :]
                found = re.search(pattern, text)
    if "--write" in sys.argv:
        README.write_text(text, encoding="utf-8", newline="\n")
        print("README.md:", "corrected" if wrong else "already right")
        wrong = []

    shown = about()
    if f"{total} tests" not in shown:
        fixed = re.sub(r"\d+ tests", f"{total} tests", shown)
        wrong.append(f'About says {shown!r}. Correct it: gh repo edit --description "{fixed}"')
    if wrong:
        sys.exit("\n".join(wrong))
    print("README and About are right.")


if __name__ == "__main__":
    main()
