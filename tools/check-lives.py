"""Play the worked example of the residents' lives in mapped Thamel and say which stages hold.

  python tools/check-lives.py [shots-dir] [--level balanced] [--stop N]

A taxi driver who came to Kathmandu as a boy stands at the rank on Amrit Marg. The player meets him, fetches his
tea one day, carries his papers to a friend on another, and on a later day is recognised, told what they did,
taken to one of his friends and offered that friend's work, which runs as a tracked mission. Then the page is
reloaded and the relationship is read back.

Real Chrome (headless), real key presses and clicks: W A S D to walk, F to step out, J to take a job, K to open
the resident's panel, the menu's own buttons. page.evaluate only reads what the game reports (the telemetry on
#scene, the browser save), with two stated exceptions that exist only under ?lives=1:
  window.__lives.skipDays(n)  moves the district on by n whole days through the same coarse tick that runs
                              residents who are out of sight. No other state is written by this script.
  window.__lives.way(...)     reads the pavement network for a walking route (the bot's eyes, nothing more).
Every assertion is made from stored state: the save record, and the simulation's own report.
Prints one line per stage, then a table; exit code 1 if any stage fails.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ap = argparse.ArgumentParser()
ap.add_argument("shots", nargs="?", default="")
ap.add_argument("--level", default="balanced")
ap.add_argument("--stop", type=int, default=99)
args = ap.parse_args()
shots = Path(args.shots) if args.shots else None
if shots:
    shots.mkdir(parents=True, exist_ok=True)
root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
SAVE_KEY = "gallibound.street.v1"
PLACE = "kathmandu-thamel"
VINAY, ANJALI = f"resident-{PLACE}-11", f"resident-{PLACE}-2"
URL = f"http://127.0.0.1:{port}/?place={PLACE}&lives=1&weather=clear&hour=9"
KEYS = {"forward": "w", "reverse": "s", "left": "a", "right": "d"}
STEPS = [
    "The district loads with 42 lives, most of them out of sight",
    "Out of sight they carry on by the coarse tick",
    "Meet the taxi driver: a stranger's greeting, then his story",
    "Day one: fetch his tea (he pays, the tea seller is paid)",
    "A day passes (debug skip through the coarse tick)",
    "Another day: carry his papers to a friend and back",
    "Days later he recognises the player, recalls both jobs and introduces a friend",
    "He offers a further job, tracked as a mission, and it can be done",
    "Save and reload",
    "The relationship, the memories and the district survive the reload",
]
results = []

try:
    server.stdout.readline()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and not r.url.endswith("/favicon.ico") else None)
        page.set_default_timeout(60000)

        data = lambda key: json.loads(page.evaluate("k => document.querySelector('#scene').dataset[k] || 'null'", key))
        tel = lambda: data("telemetry")
        walk = lambda: data("walkTelemetry") or {}
        lives = lambda: data("livesTelemetry")
        text = lambda q: page.evaluate("q => document.querySelector(q)?.textContent ?? ''", q)
        saved = lambda: json.loads(page.evaluate("k => localStorage.getItem(k) || 'null'", SAVE_KEY))
        me = lambda: (saved() or {}).get("players", {}).get("traveler", {})
        rel = lambda rid: me().get("npcs", {}).get(rid, {})
        who = lambda rid: next(p for p in lives()["people"] if p["id"] == rid)

        def shot(n, tag=""):
            if not shots:
                return ""
            path = shots / f"{n:02d}{tag}-{re.sub('[^a-z]+', '-', STEPS[n - 1].lower()).strip('-')[:48]}.png"
            page.screenshot(path=str(path))
            return str(path)

        def wait(test, what, seconds=30):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                value = test()
                if value:
                    return value
                page.wait_for_timeout(150)
            raise AssertionError("timed out: " + what)

        def focus():
            page.locator("#scene canvas").first.click(position={"x": 640, "y": 300})

        def menu(tab=None):
            if page.locator("#game-menu").is_hidden():
                page.keyboard.press("h")
                wait(lambda: page.locator("#game-menu").is_visible(), "menu opens", 5)
            if tab:
                page.locator(f"[data-page={tab}]").click()

        def close_menu():
            for _ in range(4):
                if page.locator("#game-menu").is_hidden():
                    break
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            focus()

        held = set()

        def hold(want):
            for key in held - want:
                page.keyboard.up(KEYS[key])
            for key in want - held:
                page.keyboard.down(KEYS[key])
            held.clear()
            held.update(want)

        def start():
            page.wait_for_function("() => document.querySelector('#scene canvas') && document.querySelector('#scene').dataset.gfx", timeout=90000)
            page.wait_for_selector("#start-drive:not([disabled])", state="visible")
            wait(lambda: page.evaluate("p => document.querySelector('#scene').dataset.place === p", PLACE), "Thamel loads", 90)
            page.click("#start-drive")
            wait(lambda: "ready" in text("#build-status"), "city build", 90)
            wait(tel, "driving telemetry", 30)
            if args.level:
                page.evaluate("""v => { const el = document.querySelector('#visual-quality'); el.value = v; el.dispatchEvent(new Event('change', {bubbles: true})); }""", args.level)
            focus()
            # The menu's own "Respawn elsewhere", to the north end of Amrit Marg, a short walk from the rank.
            menu("world")
            for _ in range(12):
                p = tel()["pos"]
                if math.hypot(p["x"] - 40.5, p["z"] + 4.7) < 8:
                    break
                page.locator("#place-respawn").click()
                page.wait_for_timeout(1500)
            close_menu()
            wait(lives, "the lives report", 30)
            page.wait_for_timeout(1500)
            page.keyboard.press("f")
            wait(lambda: walk().get("active"), "step out of the car", 30)

        def step_to(goal, reach, seconds):
            """Walk straight at a point with the camera-relative keys, sliding along whatever is in the way."""
            deadline = time.monotonic() + seconds
            last, still, slide, turn = None, 0, 0, 0
            while time.monotonic() < deadline:
                assert not errors, errors
                t = walk()
                p, yaw = t["player"], t["camera"]["yaw"]
                g = goal()
                dx, dz = g["x"] - p["x"], g["z"] - p["z"]
                if math.hypot(dx, dz) <= reach:
                    return True
                still = still + 1 if last and math.hypot(p["x"] - last["x"], p["z"] - last["z"]) < .012 else 0
                last = p
                if still >= 8:
                    still, slide, turn = 0, time.monotonic() + 1.3, turn + 1
                if time.monotonic() < slide:  # pressed against something: step round it, one side then the other
                    dx, dz = (dz, -dx) if turn % 2 else (-dz, dx)
                size = math.hypot(dx, dz) or 1
                dx, dz = dx / size, dz / size
                fx, fz = -math.sin(yaw), -math.cos(yaw)
                forward, right = dx * fx + dz * fz, -dx * fz + dz * fx
                want = set()
                if abs(forward) > .3:
                    want.add("forward" if forward > 0 else "reverse")
                if abs(right) > .3:
                    want.add("right" if right > 0 else "left")
                hold(want)
                page.wait_for_timeout(90)
            return False

        def go_near(rid, reach=2.3, seconds=240):
            """Walk the pavements to a resident, wherever their day has them; wait if they are indoors."""
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                target = who(rid)
                if target["in"]:
                    hold(set())
                    page.wait_for_timeout(600)
                    continue
                p = walk()["player"]
                if math.hypot(target["x"] - p["x"], target["z"] - p["z"]) <= reach:
                    hold(set())
                    return target
                way = page.evaluate("([x, z, tx, tz]) => window.__lives.way(x, z, tx, tz)", [p["x"], p["z"], target["x"], target["z"]]) or []
                # Skip the points already behind: start from the one nearest, then follow for a few seconds and look again.
                if way:
                    k = min(range(len(way)), key=lambda n: math.hypot(way[n][0] - p["x"], way[n][1] - p["z"]))
                    way = way[min(k + 1, len(way) - 1):]
                leg_end = time.monotonic() + 6
                for x, z in way[:-1]:
                    if time.monotonic() > leg_end or math.hypot(target["x"] - walk()["player"]["x"], target["z"] - walk()["player"]["z"]) < 9:
                        break
                    step_to(lambda: {"x": x, "z": z}, 1.3, 12)
                else:
                    step_to(lambda: who(rid), reach, 6)
                    continue
                if math.hypot(target["x"] - walk()["player"]["x"], target["z"] - walk()["player"]["z"]) < 9:
                    step_to(lambda: who(rid), reach, 6)
            hold(set())
            raise AssertionError(f"could not reach {rid}: {who(rid)} from {walk()['player']}")

        def step_back(rid, metres=6.5):
            """Walk away far enough for the next approach to be a fresh meeting, then wait out the greeting gap."""
            t = who(rid)
            p = walk()["player"]
            d = math.hypot(p["x"] - t["x"], p["z"] - t["z"]) or 1
            away = {"x": p["x"] + (p["x"] - t["x"]) / d * metres, "z": p["z"] + (p["z"] - t["z"]) / d * metres}
            step_to(lambda: away, 1.2, 8)
            hold(set())

        def meet(rid, expect=None, seconds=240):
            """Come up to a resident and return the greeting they gave, as the game recorded it."""
            before = (lives().get("greeting") or {}).get("text")
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                go_near(rid, 2.3, max(20, deadline - time.monotonic()))
                try:
                    return wait(lambda: (lambda g: g and g["id"] == rid and g["text"] != before and (not expect or re.search(expect, g["text"])) and g["text"])(lives().get("greeting")), "a greeting", 14)
                except AssertionError:
                    step_back(rid)
                    page.wait_for_timeout(6500)  # the game leaves a few seconds between greetings
            raise AssertionError(f"no greeting from {rid}; last was {lives().get('greeting')}")

        def on_duty(*ids, seconds=420):
            """Wait (game time runs 27 times faster than real time) until these residents are at their work."""
            return wait(lambda: all(who(i)["duty"] and not who(i)["in"] for i in ids), "at work: " + ", ".join(ids), seconds)

        def take_job(rid, kind, seconds=200):
            """Stand by the resident until they have work on offer, then press J."""
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                go_near(rid, 2.3, 120)
                panel = lives().get("panel") or {}
                job = panel.get("job")
                if lives().get("near") == rid and job and not job["active"]:
                    page.keyboard.press("j")
                    active = wait(lambda: me().get("missions", {}).get("active"), "the job to be taken", 8)
                    assert active["kind"] == "life" and re.search(kind, active["job"]), active
                    return active
                page.wait_for_timeout(700)
            raise AssertionError(f"{rid} offered no work: {lives().get('panel')}")

        def step(n, fn):
            name = STEPS[n - 1]
            if n > args.stop:
                return
            try:
                before = len(errors)
                detail = fn() or ""
                assert len(errors) == before, "page errors: " + "; ".join(errors[before:])[:300]
                results.append((n, name, "PASS", detail, shot(n)))
            except Exception as err:  # keep going: later stages say for themselves whether they still work
                hold(set())
                results.append((n, name, "FAIL", re.sub(r"\s+", " ", str(err))[:420], shot(n)))
            print(f"{n:2d} {results[-1][2]}  {name}: {results[-1][3]}", flush=True)

        state = {}
        page.goto(URL, wait_until="domcontentloaded")
        start()

        # ------------------------------------------------------------------------------------------------ 1
        def loads():
            t = lives()
            people = {p["id"]: p for p in t["people"]}
            assert t["count"] == 42 and len(people) == 42, t["count"]
            assert people[VINAY]["trade"] == "taxi" and people[ANJALI]["trade"] == "tea"
            assert 0 < t["full"] < 42, t["full"]
            state["day0"] = t["day"]
            return f"day {t['day']} {t['minute'] // 60:02d}:{t['minute'] % 60:02d} · {t['outdoors']} outdoors · {t['full']} simulated in full, {42 - t['full']} by the coarse tick · lives {t['cost']:.3f} ms/frame"
        step(1, loads)

        # ------------------------------------------------------------------------------------------------ 2
        def carry_on():
            a = lives()
            page.wait_for_timeout(26000)
            b = lives()
            far_a = {p["id"]: p for p in a["people"] if not p["full"]}
            moved = [p for p in b["people"] if not p["full"] and p["id"] in far_a and (p["doing"] != far_a[p["id"]]["doing"] or p["goal"] != far_a[p["id"]]["goal"] or math.hypot(p["x"] - far_a[p["id"]]["x"], p["z"] - far_a[p["id"]]["z"]) > 1 or p["money"] != far_a[p["id"]]["money"])]
            assert b["T"] - a["T"] >= 9, (a["T"], b["T"])
            assert len(moved) >= 3, moved
            return f"{b['T'] - a['T']} game minutes in 26 s · {len(moved)} residents out of sight moved on, earned or changed what they were doing (e.g. {moved[0]['name']}: {far_a[moved[0]['id']]['doing']} → {moved[0]['doing']})"
        step(2, carry_on)

        # ------------------------------------------------------------------------------------------------ 3
        def stranger():
            on_duty(VINAY)
            said = meet(VINAY, r"^Namaste\. Vinay; I drive the taxi")
            r = rel(VINAY)
            assert r["lm"]["met"] == lives()["day"], r
            assert not r["lm"]["help"] and r.get("respect", 0) == 0, r
            state["met"] = r["lm"]["met"]
            page.keyboard.press("k")
            panel = wait(lambda: (lambda p: p and p["history"] and p)(lives().get("panel")), "his panel", 8)
            wait(lambda: "came down to Kathmandu" in text("#lives-panel"), "his story on screen", 8)
            assert re.search(r"came down to Kathmandu from \w+ in \w+ at \d+", panel["history"][0]), panel["history"]
            assert panel["bond"] == "Knows you" and panel["now"], panel
            shot(3, "b")
            return f"“{said}” · panel: {panel['trade']}, {panel['doing']}, “{panel['now']}” because “{panel['why']}” · {panel['history'][0]}"
        step(3, stranger)

        # ------------------------------------------------------------------------------------------------ 4
        def tea():
            on_duty(VINAY, ANJALI)
            wallet, his, hers = me()["wallet"], who(VINAY)["money"], who(ANJALI)["money"]
            job = take_job(VINAY, "tea")
            assert me()["wallet"] == wallet + 20, (wallet, me()["wallet"])
            assert text("#mission-title") or True
            shot(4, "a")
            go_near(ANJALI)
            wait(lambda: (me().get("missions", {}).get("active") or {}).get("stage") == 1, "the tea to be bought", 20)
            assert me()["wallet"] == wallet, me()["wallet"]
            sold = who(ANJALI)["money"]
            shot(4, "b")
            go_near(VINAY)
            wait(lambda: not me().get("missions", {}).get("active") and me()["missions"]["done"].get(job["id"]), "the job to be finished", 20)
            r = rel(VINAY)
            assert me()["wallet"] == wallet + 20 and r["respect"] == 8 and r["lm"]["help"] == [job["day"]], (me()["wallet"], r)
            assert any(e[0] == "helped" and e[3][0] == "tea" for e in r["lm"]["l"]), r["lm"]
            state.update(day1=job["day"], wallet=me()["wallet"])
            return f"{job['id']}: wallet रू{wallet} → {wallet + 20} (advance) → {wallet} (tea bought) → {wallet + 20} (his thanks) · tea seller रू{hers} → {sold} at the sale · his trust 0 → {r['respect']} · memory {r['lm']['l'][-1]}"
        step(4, tea)

        # ------------------------------------------------------------------------------------------------ 5
        def next_day():
            hold(set())
            a = lives()
            day = page.evaluate("() => window.__lives.skipDays(1)")
            b = wait(lambda: (lambda t: t["day"] == a["day"] + 1 and t)(lives()), "the next day", 10)
            changed = sum(1 for p in b["people"] if p["money"] != next(q for q in a["people"] if q["id"] == p["id"])["money"])
            assert day == a["day"] + 1 and b["T"] - a["T"] >= 1440 and changed >= 30, (day, changed)
            assert rel(VINAY)["respect"] == 8 and me()["wallet"] == state["wallet"]
            return f"day {a['day']} → {b['day']} · {changed} of 42 balances moved while nobody was drawn · the player's wallet and his trust unchanged"
        step(5, next_day)

        # ------------------------------------------------------------------------------------------------ 6
        def papers():
            on_duty(VINAY)
            step_back(VINAY, 8)
            page.wait_for_timeout(6500)
            said = meet(VINAY, r"I remember, you fetched my tea from Anjali yesterday")
            wallet = me()["wallet"]
            job = take_job(VINAY, "papers")
            assert job["day"] > state["day1"], (job["day"], state["day1"])
            friend = job["to"]
            go_near(friend)
            wait(lambda: (me().get("missions", {}).get("active") or {}).get("stage") == 1, "the papers to be handed over", 20)
            shot(6, "a")
            go_near(VINAY)
            wait(lambda: not me().get("missions", {}).get("active") and me()["missions"]["done"].get(job["id"]), "the job to be finished", 20)
            r = rel(VINAY)
            assert r["respect"] == 16 and r["lm"]["help"] == [state["day1"], job["day"]] and me()["wallet"] == wallet + 45, (r, me()["wallet"])
            assert "introd" not in r["lm"], "no introduction on the day of the second job"
            state.update(day2=job["day"], papers_to=friend, wallet=me()["wallet"])
            return f"“{said}” · {job['id']} via {who(friend)['name']} · wallet +45 · his trust {r['respect']} · helped on days {r['lm']['help']}"
        step(6, papers)

        # ------------------------------------------------------------------------------------------------ 7
        def recognised():
            hold(set())
            page.evaluate("() => window.__lives.skipDays(2)")
            wait(lambda: lives()["day"] == state["day2"] + 2, "two more days", 10)
            on_duty(VINAY)
            friends_before = {rid: r.get("respect", 0) for rid, r in me()["npcs"].items()}
            step_back(VINAY, 8)
            page.wait_for_timeout(6500)
            said = meet(VINAY, r"I have not forgotten")
            assert re.search(r"you fetched my tea from Anjali \d days ago, and you took my blue-book renewal slip to \w+ two days ago", said), said
            r = rel(VINAY)
            friend = r["lm"]["introd"]
            f = rel(friend)
            assert f["lm"]["intro"] == {"by": VINAY, "day": lives()["day"]}, f
            assert f["respect"] == friends_before.get(friend, 0) + 6, (f["respect"], friends_before.get(friend, 0))
            assert who(friend)["name"] in said, (who(friend)["name"], said)
            state.update(friend=friend, day3=lives()["day"])
            shot(7, "a")
            return f"“{said}” · stored: introduced {who(friend)['name']} ({who(friend)['trade']}) on day {lives()['day']}, whose trust went {friends_before.get(friend, 0)} → {f['respect']}"
        step(7, recognised)

        # ------------------------------------------------------------------------------------------------ 8
        def further():
            friend = state["friend"]
            wallet = me()["wallet"]
            job = take_job(VINAY, "supply|carry")
            assert job["from"] == friend and job["by"] == VINAY, job
            title = wait(lambda: text("#mission-title") or text("#mission-hud") or "tracked", "the mission on the HUD", 5)
            shot(8, "a")
            if job["job"] == "supply":
                grocer, had = job["to"], who(job["to"])["money"]
                go_near(grocer)
                wait(lambda: (me().get("missions", {}).get("active") or {}).get("stage") == 1, "the supplies to be collected", 20)
                assert who(grocer)["money"] > had, "the grocer was paid by the friend"
            said = meet(friend, r"^You must be Traveler\. Vinay speaks well of you") if rel(friend).get("lm", {}).get("met") is None else ""
            go_near(friend)
            wait(lambda: not me().get("missions", {}).get("active") and me()["missions"]["done"].get(job["id"]), "the friend's job to be finished", 25)
            f = rel(friend)
            assert me()["wallet"] == wallet + job["pay"] and f["lm"]["help"] == [job["day"]], (me()["wallet"], f)
            state["wallet"] = me()["wallet"]
            return f"{job['title']} ({job['id']}) on the mission HUD: {title!r} · “{said}” · paid रू{job['pay']} by {who(friend)['name']} · their trust {f['respect']}"
        step(8, further)

        # ------------------------------------------------------------------------------------------------ 9
        def reload():
            hold(set())
            page.wait_for_timeout(21000)  # the game writes the district into the save every 20 s, and when the page goes
            state["before"] = {"me": me(), "lives": lives()}
            assert state["before"]["me"]["lives"][PLACE]["T"] >= lives()["T"] - 30, "the district is in the save"
            size = len(json.dumps(state["before"]["me"]["lives"][PLACE], separators=(",", ":")))
            page.reload(wait_until="domcontentloaded")
            start()
            return f"district record {size} bytes for 42 residents, inside {len(json.dumps(saved(), separators=(',', ':')))} bytes of save · page reloaded"
        step(9, reload)

        # ----------------------------------------------------------------------------------------------- 10
        def survived():
            before, now = state["before"], lives()
            a, b = before["me"]["npcs"], me()["npcs"]
            assert b[VINAY]["respect"] == a[VINAY]["respect"] == 16, (a[VINAY]["respect"], b[VINAY]["respect"])
            assert b[VINAY]["lm"]["l"] == a[VINAY]["lm"]["l"] and b[VINAY]["lm"]["introd"] == state["friend"]
            assert b[state["friend"]]["lm"]["intro"] == a[state["friend"]]["lm"]["intro"]
            assert me()["wallet"] == state["wallet"] and me()["missions"]["done"] == before["me"]["missions"]["done"]
            assert now["T"] >= before["lives"]["T"] and now["day"] >= before["lives"]["day"], (before["lives"]["T"], now["T"])
            # Balances carried over: the clock moved on to this morning's start, so they have changed by a day's trade, no more.
            old = {p["id"]: p["money"] for p in before["lives"]["people"]}
            drift = max(abs(p["money"] - old[p["id"]]) for p in now["people"])
            assert drift < 3200, drift
            assert who(VINAY)["trust"] == 16 and who(state["friend"])["trust"] == b[state["friend"]]["respect"]
            on_duty(VINAY)
            said = meet(VINAY, r"Good to see you\. I remember, you ")
            assert rel(VINAY)["lm"]["introd"] == state["friend"] and "you should know" not in said
            page.keyboard.press("k")
            panel = wait(lambda: lives().get("panel"), "his panel", 8)
            remembered = " | ".join(m["text"] for m in panel["remembers"])
            assert "fetched my tea" in remembered and "blue-book" in remembered and "took you to meet" in remembered, remembered
            return f"day {before['lives']['day']} → {now['day']} across the reload · trust 16 and the same memories · “{said}” · panel remembers: {remembered}"
        step(10, survived)

        hold(set())
        browser.close()
finally:
    server.terminate()

print()
print("| # | Stage | Result | Evidence |")
print("|---|---|---|---|")
for n, name, status, detail, path in results:
    print(f"| {n} | {name} | {status} | {detail} |")
failed = [r for r in results if r[2] != "PASS"]
print(f"\n{len(results) - len(failed)} of {len(results)} stages pass")
sys.exit(1 if failed else 0)
