"""Fill f2-brief-template.txt for the next feature waves (B5b-1, B5b-2, B5c, B6b-1, B6b-2, B7b, B7c, B8).

Usage:
  python mk_f2.py --base <integration hash> --merged "B5a=<hash>,B4b=<hash>,..." \
      [--running "B5b-2,B5c,..."] [--port ID=NNNN ...] [--bundle 191.61] [--flag name=value ...] ID [ID ...]

--merged   the dependency merges to name (only those listed in the task's DEPS are printed for that task).
--running  the tasks that run at the same time (their areas go into the Scope paragraph).
--flag     b7b=merged|open (B7c deliverable 2); defines=b4b|b8 (B8: who adds the __APP_VERSION__ defines).
Writes scratch/<id>-dispatch.txt (LF, UTF-8) for each ID and prints the size.
"""
import argparse
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
TEMPLATE = (HERE / "f2-brief-template.txt").read_bytes().decode("utf-8").replace("\r\n", "\n")

AREAS = {
    "B4b": "B4b (apps/web/src/sync/, workers/sync.worker.ts, db/keys.ts)",
    "B5a": "B5a (apps/web/src/features/nutrition/ except scan/, off/, library/ and ask-ai/)",
    "B6a": "B6a (apps/web/src/features/training/)",
    "B7a1": "B7a1 (features/onboarding/, features/targets/, lib/install.ts)",
    "B7a2": "B7a2 (features/body/, packages/core/src/body/navy.ts)",
    "B2c": "B2c (tools/data/, the exercise catalog fixtures)",
    "B5b-1": "B5b-1 (features/nutrition/scan/ and off/, workers/barcode.worker.ts, core/nutrition/barcode.ts, "
    "e2e/nutrition-scan* and nutrition-off*)",
    "B5b-2": "B5b-2 (features/nutrition/library/, workers/search.worker.ts, e2e/nutrition-library*)",
    "B5c": "B5c (features/nutrition/ask-ai/, core/text/assistant-reply.ts, e2e/nutrition-ask-ai*)",
    "B6b-1": "B6b-1 (features/training/routines/, programs/ and progression/, core/training/ additions)",
    "B6b-2": "B6b-2 (features/training/share/, progression/deload.ts)",
    "B7b": "B7b (features/progress/, e2e/progress-*)",
    "B7c": "B7c (features/targets/checkin/, e2e/checkin-*)",
    "B8": "B8 (features/settings/, features/account/, app/pwa.ts, e2e/settings|account|data|about-*)",
}

NOTE_FILES = {
    "B4a": "docs/notes/B4a.md",
    "U1f": "docs/notes/U1f.md",
    "B4b": "docs/notes/B4b.md",
    "B5a": "docs/notes/B5a.md",
    "B6a": "docs/notes/B6a.md",
    "B7a1": "docs/notes/B7a1.md",
    "B7a2": "docs/notes/B7a2.md",
    "B1d": "docs/notes/B1d.md",
    "B2b": "docs/notes/B2b.md",
    "B2c": "docs/notes/B2c.md",
    "B3b": "docs/notes/B3b.md",
    "B6b-1": "docs/notes/B6b-1.md",
    "B7b": "docs/notes/B7b.md",
}

SHARED_INDEX = (
    "- B5b-1 and B5b-2 share apps/web/src/features/nutrition/index.ts: each edits only its own keys of the "
    "contributions object, exactly as both specs' Allowed paths say. The coordinator merges B5b-1 first and "
    "resolves the import lines.\n"
)

B5A_POLISH = (
    "- A short B5a polish round runs at the same time on B5a's own branch. It changes only: the error state in "
    "diary/DiaryPage.tsx, diary/MicrosSheet.tsx, today/NutritionCard.tsx and the UsageTab in add/AddFoodPage.tsx; "
    "isPending to isDisabled on the submit buttons in add/ServingPicker.tsx, diary/EntryEditSheet.tsx and "
    "add/MultiAddPanel.tsx; the FoodChildLayout doc comment in routes.tsx (Ask AI moves to the pane bullet); story IDs "
    "in three nutrition E2E titles; and perhaps the K33 mask in e2e/fixtures/nutrition/axe.ts. Don't make those "
    "changes yourself, and don't rely on that mask: use isDisabled, not isPending, on your own buttons that navigate "
    "or close. The coordinator merges the polish into integration and resolves any overlap.\n"
)

TASKS = {
    "B5b-1": dict(
        TITLE="Barcode scan and Open Food Facts lookups",
        REVIEWER="gemini-4-neon-high",
        SCOPE="nutrition",
        PORT="4900",
        DEPS=["B5a"],
        NOTES=["B5a", "B4a", "U1f"],
        EXTRA=SHARED_INDEX
        + B5A_POLISH
        + (
            "- docs/notes/B5a-review.md (Re-review 1, section 3) gives the exact routes.tsx addition for "
            "/food/$day/scan: parseScanFoodSearch (reusing parseAddFoodSearch) and scanRoute with staticData "
            "{ foodLayout: 'modal' } in DAY_CHILD_ROUTES.\n"
            "- B5c may run at the same time and registers /food/$day/ask-ai in features/nutrition/routes.tsx "
            "through the same child-route seam you use for /food/$day/scan. Keep your edit there to your own "
            "lines; the coordinator resolves the imports when the second of the two merges.\n"
            "- Desktop layout: /food/$day/scan is a 560 px ModalDialog over the single-column diary on desktop "
            "(full screen below 1024 px), never the right-hand pane. Declare that layout on your route through the "
            "layout seam B5a's note documents (Fix round section); do not edit DiaryPage.tsx.\n"
            "- zxing-wasm 3.1.8 is installed and the CSP already allows https://world.openfoodfacts.org and "
            "https://search.openfoodfacts.org (apps/web/public/_headers). No E2E test may reach the live Open "
            "Food Facts API: route every request to the recorded fixtures (small text files only).\n"
        ),
    ),
    "B5b-2": dict(
        TITLE="Food library: custom foods, recipes, saved meals",
        REVIEWER="gemini-4-neon-high",
        SCOPE="nutrition",
        PORT="4905",
        DEPS=["B5a"],
        NOTES=["B5a", "B4a", "U1f"],
        EXTRA=SHARED_INDEX
        + B5A_POLISH
        + (
            "- B5c may run at the same time and edits B5a's Multi-Add review and save components on other lines "
            "than your Create food link; keep your edits there small and additive.\n"
            "- Register /food/library/* through the routes key of features/nutrition/index.ts, as your spec's "
            "Allowed paths say, not through FOOD_ROUTES in routes.tsx (the B5a review mentions FOOD_ROUTES, but "
            "routes.tsx belongs to B5b-1 and B5c). B5a's index.ts has routes: nutritionRoutes, so yours becomes "
            "(parent) => [...nutritionRoutes(parent), ...libraryRoutes(parent)].\n"
            "- Create food on a no-match Multi-Add row is yours (docs/notes/B5a.md, Open issues).\n"
        ),
    ),
    "B5c": dict(
        TITLE="Ask your AI: meal photo to AI estimate lines",
        REVIEWER="gemini-4-neon-high",
        SCOPE="nutrition",
        PORT="4920",
        DEPS=["B5a", "U1f"],
        NOTES=["B5a", "B4a", "U1f"],
        EXTRA=B5A_POLISH
        + (
            "- The user decision is option 1 only (ADR-0008): the user shares the photo with their own assistant "
            "and pastes the reply back. No server, keys, OAuth or network call of any kind from this feature.\n"
            "- B5a's note names the seams this spec uses (B5c.md lines 35-36: the /food/$day child-route seam, the "
            "Quick tab, the Multi-Add review and save components, the Undo toast and the estimated badge). If one "
            "is missing or cannot take your inputs through a small additive edit, stop and ask (B5c.md line 285).\n"
            "- B5b-1 may run at the same time and adds /food/$day/scan to features/nutrition/routes.tsx; B5b-2 "
            "edits the Multi-Add review's Create food link. Keep your edits in those files to your own lines.\n"
            "- Desktop layout: /food/$day/ask-ai renders in the diary's right-hand pane, like /food/$day/add. "
            "Declare that on your route through the layout seam B5a's note documents (Fix round section); do not "
            "edit DiaryPage.tsx. B5a's tab=quick has a Quick Add | Multi-Add toggle with room at the end of the row "
            "for your Ask AI link, and router state { quickMode: 'multi' } opens Multi-Add with its text box "
            "focused (B5c.md item 13).\n"
            "- docs/notes/B5a-review.md (Re-review 1, section 3) gives the exact addition for /food/$day/ask-ai: "
            "focusAskAi in HistoryState, parseAskAiSearch and askAiRoute with staticData { foodLayout: 'pane' }. "
            "Your spec puts the route definition in ask-ai/routes.tsx; register it in DAY_CHILD_ROUTES.\n"
            "- B5a already added the 'apps/web/src/features/nutrition/**' coverage line to vitest.config.ts: leave "
            "that file alone.\n"
        ),
    ),
    "B6b-1": dict(
        TITLE="Routines, programs, schedule, onboarding program step, Adapt for <gym>",
        REVIEWER="claude-sonnet-5-5-high",
        SCOPE="training",
        PORT="4930",
        DEPS=["B6a", "B7a1", "B1d", "B2b", "B2c"],
        NOTES=["B6a", "B7a1", "B1d", "B2b", "B2c", "B4a", "U1f"],
        EXTRA=(
            "- Gym profiles change only through B6a's writeGyms, or in onboarding through the slot's settingsPatch "
            "with B6a's prepareGyms; never write settings.gyms directly (spec Allowed paths).\n"
            "- B2b's needs tags and B2c's bodyweight substitutes are in the catalog: use the fixture catalog in "
            "tests, never the full data bundle.\n"
        ),
    ),
    "B6b-2": dict(
        TITLE="Readiness, deloads, template update, share card",
        REVIEWER="claude-sonnet-5-5-high",
        SCOPE="training",
        PORT="4990",
        DEPS=["B6b-1"],
        NOTES=["B6b-1", "B6a", "B4a", "U1f"],
        EXTRA="",
    ),
    "B7b": dict(
        TITLE="Progress screens: strength score, volume, freshness, trends",
        REVIEWER="gemini-4-neon-high",
        SCOPE="progress",
        PORT="4970",
        DEPS=["B5a", "B6a", "B7a1", "B7a2"],
        NOTES=["B5a", "B6a", "B7a1", "B7a2", "B4a", "U1f"],
        EXTRA=(
            "- No edits in packages/core: if a pure helper is missing, propose it in your note and stop and ask "
            "(spec Allowed paths).\n"
            "- B7c may run at the same time; it touches your adaptive-expenditure card only after you merge.\n"
        ),
    ),
    "B7c": dict(
        TITLE="Weekly check-in flow",
        REVIEWER="gemini-4-neon-high",
        SCOPE="targets",
        PORT="4935",
        DEPS=["B7a1", "B7a2", "U1f"],
        NOTES=["B7a1", "B7a2", "B4a", "U1f"],
        EXTRA="{B7B_STATE}"
        + (
            "- Deliverable 11's \"Weekly check-in\" link: B7a1 moved the Check-in weekday Select out of TargetsPage.tsx "
            "into apps/web/src/features/targets/sections/ScheduleSections.tsx (the Select with "
            "selectedKey={String(draft.checkInWeekday)}). Put the link beside that Select, shown when mode is 'adaptive' "
            "(deliverable 11). For that one link, ScheduleSections.tsx replaces TargetsPage.tsx in your Allowed paths; "
            "touch nothing else in either file, and list the difference in your note.\n"
            "- B7a1 (docs/notes/B7a1.md): buildCheckInInput(day) is async and loads checkInInput.ts on demand; it "
            "returns everything proposeCheckIn needs. Its save.ts throws UnsafeTargetsError before any write when "
            "decideCheckIn returns status 'unsafe', and the editor shows the reasons: handle 'unsafe' the same way on "
            "Accept. B7a1's Today cards are targets.lowIntake (order 5) and targets.setup (order 10).\n"
            "- B7a2 (docs/notes/B7a2.md, useWeightTrend contract): features/body/index.ts exports useWeightTrend for "
            "React and getWeightTrend(db?, calcVersion?) (a Promise of the same value, from B4a's derived cache) for "
            "non-React code such as your tdee cache's compute(db); both carry weeklyRateKg. Import only through features/body/index.ts.\n"
            "- vitest.config.ts already has B7a1's features/targets coverage line, which covers checkin/; add no "
            "line.\n"
        ),
    ),
    "B8": dict(
        TITLE="Account, settings, data, about, diagnostics, install and update UX",
        REVIEWER="claude-sonnet-5-5-high",
        SCOPE="settings",
        PORT="4995",
        DEPS=["B4b", "B6a", "B7a1", "U1f"],
        NOTES=["B4b", "B6a", "B7a1", "B4a", "U1f", "B3b"],
        EXTRA="{DEFINES_STATE}",
    ),
}

FLAG_TEXT = {
    ("b7b", "merged"): (
        "- B7b has merged: do deliverable 2 (move B7b's adaptive-expenditure card onto your useTdee and delete "
        "features/progress/nutrition/adaptiveExpenditure.ts and its test), as the spec's Allowed paths say.\n"
    ),
    ("b7b", "open"): (
        "- B7b has not merged and may run at the same time: skip deliverable 2 and leave features/progress/ "
        "alone; say in your note that deliverable 2 moves to whichever task merges second.\n"
    ),
    ("defines", "b4b"): (
        "- B4b already added the build-time version defines; do not edit apps/web/vite.config.ts or "
        "apps/web/src/vite-env.d.ts.\n"
    ),
    ("defines", "b8"): (
        "- B4b did not add the build-time version defines: add the two define entries in apps/web/vite.config.ts "
        "and apps/web/src/vite-env.d.ts as the spec says.\n"
    ),
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--merged", required=True)
    ap.add_argument("--running", default="")
    ap.add_argument("--port", action="append", default=[])
    ap.add_argument("--bundle", default="191.61")
    ap.add_argument("--eager", default="1.5")
    ap.add_argument("--flag", action="append", default=[])
    ap.add_argument("ids", nargs="+")
    a = ap.parse_args()
    merged = dict(p.split("=", 1) for p in a.merged.split(",") if p)
    running = [r for r in a.running.split(",") if r]
    ports = dict(p.split("=", 1) for p in a.port)
    flags = dict(p.split("=", 1) for p in a.flag)
    for tid in a.ids:
        t = dict(TASKS[tid])
        missing = [d for d in t["DEPS"] if d not in merged]
        if missing:
            sys.exit(f"{tid}: dependencies not in --merged: {missing}")
        merged_txt = ", ".join(f"{d} (merge {merged[d]})" for d in t["DEPS"])
        notes = [NOTE_FILES[n] for n in t["NOTES"]]
        notes_txt = ", ".join(notes[:-1]) + " and " + notes[-1] if len(notes) > 1 else notes[0]
        others = [AREAS[r] for r in running if r != tid]
        parallel = (
            "Other tasks run at the same time in their own worktrees: " + "; ".join(others) + "."
            if others
            else "Other tasks may run at the same time in their own worktrees."
        )
        extra = t["EXTRA"]
        if "{B7B_STATE}" in extra:
            extra = extra.replace("{B7B_STATE}", FLAG_TEXT[("b7b", flags["b7b"])])
        if "{DEFINES_STATE}" in extra:
            extra = extra.replace("{DEFINES_STATE}", FLAG_TEXT[("defines", flags["defines"])])
        repl = dict(
            ID=tid,
            TITLE=t["TITLE"],
            REVIEWER=t["REVIEWER"],
            SCOPE=t["SCOPE"],
            PORT=ports.get(tid, t["PORT"]),
            BASE=a.base,
            MERGED=merged_txt,
            NOTES=notes_txt,
            BUNDLE=a.bundle,
            EAGER=a.eager,
            PARALLEL=parallel,
            EXTRA=extra,
        )
        text = TEMPLATE
        for k, v in repl.items():
            text = text.replace("{" + k + "}", v)
        left = [k for k in repl if "{" + k + "}" in text]
        if left:
            sys.exit(f"{tid}: unfilled {left}")
        out = HERE / f"{tid.lower()}-dispatch.txt"
        out.write_bytes(text.encode("utf-8"))
        print(f"{out.name}: {len(text.encode('utf-8'))} B")


if __name__ == "__main__":
    main()
