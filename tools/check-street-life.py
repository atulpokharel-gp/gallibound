"""Walk Asan on a disposable server: trash talk, a fight, a life story and the guessing game."""
import json
import math
import os
from pathlib import Path
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
root = Path(__file__).resolve().parents[1]
shots = Path(sys.argv[1]) if len(sys.argv) > 1 else None
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
server = subprocess.Popen(
    ["node", "serve.mjs"], cwd=root / "visual-v4", stdout=subprocess.PIPE,
    env=dict(os.environ, MONSOON_PORT=str(port), OPENAI_API_KEY=""),
)
KEYS = {"forward": "w", "reverse": "s", "left": "a", "right": "d"}

try:
    print(server.stdout.readline(), flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 and not r.url.endswith("/favicon.ico") else None)
        page.set_default_timeout(90000)
        page.goto(f"http://127.0.0.1:{port}/", wait_until="domcontentloaded")

        def shot(name):
            if shots:
                page.screenshot(path=str(shots / f"{name}.png"))

        def walk():
            return json.loads(page.evaluate("() => document.querySelector('#scene').dataset.walkTelemetry || '{}'"))

        def wait(test, what, seconds=40):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                assert not errors, errors
                value = test()
                if value:
                    return value
                page.wait_for_timeout(120)
            raise AssertionError(what)

        held = set()

        def hold(want):
            for key in held - want:
                page.keyboard.up(KEYS[key])
            for key in want - held:
                page.keyboard.down(KEYS[key])
            held.clear()
            held.update(want)

        def go_to(target, reach=1.15, seconds=60):
            """Walk to a point with the camera-relative keys, sliding along whatever is in the way."""
            deadline = time.monotonic() + seconds
            last, still, slide, turn = None, 0, 0, 0
            while time.monotonic() < deadline:
                assert not errors, errors
                t = walk()
                p, yaw = t["player"], t["camera"]["yaw"]
                goal = target()
                dx, dz = goal["x"] - p["x"], goal["z"] - p["z"]
                if math.hypot(dx, dz) <= reach:
                    hold(set())
                    return t
                still = still + 1 if last and math.hypot(p["x"] - last["x"], p["z"] - last["z"]) < .012 else 0
                last = p
                if still >= 8:
                    # Pressed against a parked car or a stall: go along the street first, towards the goal,
                    # then the other way, then step back off the kerb.
                    still, slide, turn = 0, time.monotonic() + 2.4, turn + 1
                if time.monotonic() < slide:
                    along = math.copysign(1, dz if abs(dz) > .5 else 1) * (1 if turn % 2 else -1) * (-1 if turn % 4 < 2 else 1)
                    dx, dz = (-math.copysign(.8, p["x"]) if turn % 4 >= 2 else 0), along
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
                page.wait_for_timeout(100)
            hold(set())
            raise AssertionError(("could not reach", target(), walk()["player"]))

        def actor(name):
            return lambda: next(a for a in walk()["actors"] if a["id"] == name)["position"]

        def near(name, reach=2.6, seconds=150):
            go_to(actor(name), reach, seconds)
            wait(lambda: walk()["nearest"] and walk()["nearest"]["id"] == name and walk()["nearest"]["rig"]["state"] == "ready", name + " ready")

        def step_out():
            page.click("#start-drive")  # the start screen comes back on every load
            wait(lambda: page.evaluate("() => document.querySelector('#build-status').textContent.includes('ready')"), "city build", 90)
            page.locator("canvas").first.click()
            page.keyboard.press("f")
            wait(lambda: walk().get("active"), "step out of the car")

        def closest(ok):
            me = walk()["player"]
            return min((a for a in walk()["actors"] if a["enabled"] and ok(a)),
                       key=lambda a: math.hypot(a["position"]["x"] - me["x"], a["position"]["z"] - me["z"]))

        def start_mission(title):
            page.keyboard.press("h")
            page.locator("[data-page=missions]").click()
            page.locator("#mission-board .mission", has_text=title).locator("button").click()
            page.keyboard.press("Escape")
            wait(lambda: page.locator("#game-menu").is_hidden(), "menu closed")
            page.locator("canvas").first.click()
            wait(lambda: page.locator("#mission-tracker").is_visible(), "tracker for " + title, 5)

        street = lambda: walk()["street"]

        def close_menu():
            for _ in range(4):
                if page.locator("#game-menu").is_hidden():
                    break
                page.keyboard.press("Escape")
                page.wait_for_timeout(150)
            page.locator("canvas").first.click()
        step_out()
        assert page.locator("#foot-hud").is_visible() and page.locator("#foot-actions").is_visible()
        assert street()["hp"] == 100 and street()["wallet"] == 120, street()
        shot("01-on-foot")

        # A first meeting is an ordinary greeting; the life story comes out in order.
        friend = closest(lambda a: a["id"] != "biraj" and a["position"]["x"] > 0)["id"]
        near(friend)
        page.keyboard.press("e")
        page.locator("#npc-story").click()
        first = page.locator("#npc-response").inner_text()
        page.locator("#npc-story").click()
        second = page.locator("#npc-response").inner_text()
        assert first and second and first != second, (first, second)
        print("Story:", first, "/", second, flush=True)
        page.locator("#npc-gossip").click()
        print("Gossip:", page.locator("#npc-response").inner_text(), flush=True)

        # Type sweetly in Nepali: the answer comes back in Nepali, in the same manner.
        page.locator("#npc-message").fill("हजुर, कृपया मलाई मद्दत गर्नुहोस्")
        page.keyboard.press("Enter")
        wait(lambda: "हजुर" in page.locator("#npc-response").inner_text(), "sweet Nepali reply", 6)
        print("Sweet Nepali:", page.locator("#npc-response").inner_text(), flush=True)
        page.locator("#npc-story").click()
        wait(lambda: any("\u0900" <= c <= "\u097f" for c in page.locator("#npc-response").inner_text()), "life story in Nepali", 6)
        print("Nepali story:", page.locator("#npc-response").inner_text(), flush=True)
        page.locator("#npc-message").fill("HEY WHAT IS YOUR NAME")
        page.keyboard.press("Enter")
        wait(lambda: page.locator("#npc-response").inner_text().rstrip().endswith("!"), "shouted reply", 6)
        print("Shouted:", page.locator("#npc-response").inner_text(), flush=True)
        shot("02-story")

        # Guess who, solved with the game's own fact table, pays out.
        page.locator("#npc-guess").click()
        page.locator("#guess").wait_for(state="visible")
        before = street()["wallet"]
        for _ in range(10):
            wait(lambda: street()["guess"], "guess state", 6)
            pick = page.evaluate("""async asked => {
              const m = await import('/missions.js'), w = await import('/walk-state.js');
              const host = document.querySelector('#guess-heading').textContent.split(' · ')[1];
              let left = w.NPC_PROFILES.filter(p => p.name !== host && asked.every(a => m.traitOf(p.id, a.id) === a.answer));
              if (left.length === 1) return {name: left[0].name};
              const q = m.QUESTIONS.filter(q => !asked.some(a => a.id === q.id))
                .map(q => [Math.abs(left.filter(p => m.traitOf(p.id, q.id)).length - left.length / 2), q.id]).sort((a, b) => a[0] - b[0])[0][1];
              return {question: q};
            }""", street()["guess"]["asked"])
            if "name" in pick:
                page.locator("#guess-name").select_option(pick["name"])
                page.locator("#guess-go").click()
                break
            count = len(street()["guess"]["asked"])
            page.locator(f"#guess-questions button[data-q={pick['question']}]").click()
            wait(lambda: len(street()["guess"]["asked"]) == count + 1, "question answered", 6)
        wait(lambda: street()["wallet"] > before, "guess who payout", 6)
        print("Guess who paid", street()["wallet"] - before, flush=True)
        shot("03-guess-who")
        page.keyboard.press("Escape")
        page.locator("#guess").wait_for(state="hidden")
        close_menu()

        # Work the crowd: three people talked into blocking the road, then hold it.
        start_mission("Work the crowd")
        assert page.locator("#mission-board .mission").count() == 10
        levers = page.evaluate("async () => (await import('/missions.js')).LEVERS")
        order = ["money", "pride", "justice", "family"]
        before, recruited = street()["wallet"], []
        while len(recruited) < 3:
            who = closest(lambda a: a["id"] not in recruited and levers[a["id"]] != "law" and a["position"]["x"] > 0)["id"]
            near(who)
            page.keyboard.press("q")
            try:
                page.locator("#pitch").wait_for(state="visible", timeout=5000)
            except Exception:
                raise AssertionError(("pitch did not open", who, page.locator("#action-toast").inner_text(), page.locator("#foot-hint").inner_text(),
                                      walk()["nearest"]["id"], street()["mission"], page.evaluate("() => [document.activeElement?.tagName, document.activeElement?.id, document.querySelector('#game-menu').hidden]")))
            page.locator("#pitch-approaches button").nth(order.index(levers[who])).click()
            wait(lambda: who in (street()["mission"] or {}).get("joined", []), who + " joins", 6)
            print("Recruited", who, "with", levers[who], "-", page.locator("#pitch-log div").last.inner_text(), flush=True)
            if not recruited:
                shot("04-pitch")
            assert page.locator("#pitch").is_visible(), "the answer stays on screen"
            page.keyboard.press("Escape")
            page.locator("#pitch").wait_for(state="hidden")
            page.locator("canvas").first.click()
            recruited.append(who)
        spot = page.evaluate("async z => { const m = await import('/missions.js'), c = await import('/city-schedule.js'); return m.RALLIES[c.zoneAt(z).id].spot; }", walk()["player"]["z"])
        spot = page.evaluate("async id => (await import('/missions.js')).RALLIES[id].spot", street()["mission"]["rally"])
        go_to(lambda: spot, 2.5, 150)
        wait(lambda: (street()["mission"] or {}).get("stage") == 2, "crowd takes the road", 60)
        shot("05-crowd")
        pursuit = lambda: json.loads(page.evaluate("() => document.querySelector('#scene').dataset.pursuit || '{}'"))
        assert not pursuit().get("level"), "nobody calls the police until the road has been held"
        wait(lambda: street()["mission"] is None, "road held", 30)
        assert street()["wallet"] >= before + 140 - 30, (before, street())
        wait(lambda: pursuit().get("level", 0) >= 1, "police respond to the crowd", 10)
        print("Crowd mission paid", street()["wallet"] - before, "·", pursuit().get("reason"), "· wanted", pursuit().get("level"), flush=True)
        officer = wait(lambda: walk().get("chaser"), "an officer comes for the player on foot", 20)
        print("On foot:", officer, "is walking the player down", flush=True)
        shot("05b-foot-police")
        assert not errors, errors

        # A returning face: three days later (clock moved in the save), the same person remembers.
        page.evaluate("""friend => {
          const key = 'gallibound.street.v1', save = JSON.parse(localStorage.getItem(key)), me = save.players.traveler;
          me.npcs[friend].last -= 3 * 86400000; me.missions.active = {id: 'familiar-face', kind: 'return', started: Date.now(), stage: 0};
          me.hp = 60; localStorage.setItem(key, JSON.stringify(save));
        }""", friend)
        page.reload(wait_until="domcontentloaded")
        step_out()
        wait(lambda: street()["hp"] == 60, "health restored from the browser save", 6)
        before = street()["wallet"]
        near(friend, 2.4)
        page.keyboard.press("e")
        wait(lambda: street()["wallet"] == before + 100, "familiar face payout", 15)
        line = page.locator("#walk-subtitle").inner_text()
        assert "3" in line, line
        print("Remembered:", line, flush=True)
        shot("06-remembered")
        close_menu()

        # Beef until somebody snaps, fight back, then buy tea.
        tough = {"thug", "commuter", "driver", "mechanic", "bike_driver", "tempo_driver", "vendor", "bus_driver"}
        rid = closest(lambda a: a["role"] in tough and a["position"]["x"] > 0)["id"]
        print("Rival:", rid, flush=True)
        near(rid, 2.8, 300)
        for attempt in range(5):
            if street()["fighting"]:
                break
            page.keyboard.press("t")
            page.wait_for_timeout(2900)
        wait(lambda: street()["fighting"], "rival squares up", 10)
        assert page.locator("#foe-bar").is_visible()
        wait(lambda: street()["hp"] < 60, "rival lands a punch", 25)
        shot("07-fight")
        page.keyboard.down("Space")
        wait(lambda: street()["blocking"], "block", 5)
        page.keyboard.up("Space")
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline and not pursuit().get("outcome"):
            s = street()
            foe = next((f for f in s["foes"] if f["id"] == rid), None)
            if not foe or foe["state"] in ("down", "yield", "calm"):
                break
            try:
                go_to(actor(rid), 1.4, 4)
            except AssertionError:
                pass  # the rival walks up to the player anyway
            page.keyboard.press("x")
            page.wait_for_timeout(230)
        print("After the fight:", json.dumps({k: street()[k] for k in ("hp", "wallet", "cred")}), pursuit().get("outcome"), flush=True)
        if not pursuit().get("outcome"):
            seller = closest(lambda a: a["role"] in ("shopkeeper", "vendor"))["id"]
            wait(lambda: not any(f["id"] == seller and f["state"] != "calm" for f in street()["foes"]), "seller calm again", 30)
            near(seller, 2.6, 300)
            hp, wallet = street()["hp"], street()["wallet"]
            page.keyboard.press("b")
            wait(lambda: street()["wallet"] == wallet - 20 and street()["hp"] > hp, "tea bought", 6)
            print("Tea:", hp, "->", street()["hp"], "health for 20", flush=True)
        assert not errors, errors
        browser.close()
        print("Street life check passed", flush=True)
finally:
    server.terminate()
