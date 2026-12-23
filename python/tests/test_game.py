import json
import pathlib
import random
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import oracle as kit  # noqa: E402
from oracle import ColdBootOracle, GameError, decay_schedule, expand_key  # noqa: E402
import run_game  # noqa: E402
from run_game import GameStopped, Runner  # noqa: E402
from solutions.schedule_recover import _expand_key, _recover_image, recover  # noqa: E402

FIPS_KEY = bytes.fromhex("2b7e151628aed2a6abf7158809cf4f3c")
KEY = bytes(range(16))
SOLUTION = (ROOT / "solutions" / "schedule_recover.py").read_text(encoding="utf-8")
STARTER = (ROOT / "starters" / "recover.py").read_text(encoding="utf-8")
# The control: the worked solution with its key idea removed. It returns the
# first 16 image bytes unchanged and never uses the round keys.
CONTROL = SOLUTION.replace("    return _recover_image(image)\n", "    return image[:16]\n")


def game_with(key=KEY, seed=1):
    return ColdBootOracle(key, random.Random(seed).random)


def play(source, games):
    """Run `source` through the separate-process runner, one game per item."""
    with Runner(source) as runner:
        return [runner.play(game) for game in games]


class ScheduleAndFixtureTests(unittest.TestCase):
    def test_fips_197_appendix_a1_schedule_edges(self):
        for expansion in (_expand_key, expand_key):
            schedule = expansion(FIPS_KEY)
            self.assertEqual(schedule[16:32].hex(), "a0fafe1788542cb123a339392a6c7605")
            self.assertEqual(schedule[-4:].hex(), "b6630ca6")

    def test_judge_and_worked_solution_expand_alike(self):
        generator = random.Random(3)
        for _ in range(50):
            key = generator.randbytes(16)
            self.assertEqual(expand_key(key), _expand_key(key))

    def test_shared_fixture_is_reproduced_by_the_independent_python_model(self):
        fixture = json.loads((ROOT / "fixtures" / "recovery-vector.json").read_text())
        mask = 0xFFFFFFFF
        seed = fixture["seed_u32"]
        state = [
            seed & mask,
            (seed ^ 0x85EBCA6B) & mask,
            (seed ^ 0xC2B2AE35) & mask,
            (seed ^ 0x27D4EB2F) & mask,
        ]

        def rotl(value, count):
            return ((value << count) | (value >> (32 - count))) & mask

        def fixture_random():
            result = (rotl((state[1] * 5) & mask, 7) * 9) & mask
            temporary = (state[1] << 9) & mask
            state[2] ^= state[0]
            state[3] ^= state[1]
            state[1] ^= state[2]
            state[0] ^= state[3]
            state[2] = (state[2] ^ temporary) & mask
            state[3] = rotl(state[3], 11)
            state[0] &= mask
            state[1] &= mask
            return result / 2**32

        key = bytes.fromhex(fixture["key_hex"])
        image = decay_schedule(expand_key(key), fixture_random)
        self.assertEqual(image.hex(), fixture["image_hex"])

    def test_decay_never_creates_a_one_bit_and_clears_about_a_fifth(self):
        schedule = expand_key(KEY)
        image = decay_schedule(schedule, random.Random(7).random)
        self.assertTrue(all(observed & ~stored == 0 for stored, observed in zip(schedule, image)))
        ones = sum(byte.bit_count() for byte in schedule)
        lost = ones - sum(byte.bit_count() for byte in image)
        self.assertGreater(lost / ones, 0.1)
        self.assertLess(lost / ones, 0.3)

    def test_constants_match_the_page(self):
        self.assertEqual((kit.KEY_BYTES, kit.SCHEDULE_BYTES, kit.D0, kit.D1, kit.IMAGE_CALLS), (16, 176, 0.2, 0.0, 1))
        # The page stops a game after 4,000 ms.
        self.assertEqual(run_game.TIME_LIMIT, 4.0)


class GameRuleTests(unittest.TestCase):
    def test_every_game_draws_a_fresh_key_and_image(self):
        first, second = kit.create_game(), kit.create_game()
        self.assertNotEqual(first.image(), second.image())
        self.assertNotEqual(first._key, second._key)

    def test_exact_key_wins(self):
        game = game_with()
        game.image()
        outcome = game.finish(KEY)
        self.assertTrue(outcome.won)
        self.assertEqual((outcome.title, outcome.detail), (kit.TITLE_WON, kit.DETAIL_WON))
        self.assertEqual(outcome.record["exact_match"], True)

    def test_key_that_contradicts_the_image_loses(self):
        game = game_with()
        game.image()
        outcome = game.finish(bytes(16))
        self.assertFalse(outcome.won)
        self.assertEqual((outcome.title, outcome.detail), (kit.TITLE_LOST, kit.DETAIL_CONTRADICTS))

    def test_key_that_fits_the_image_but_is_not_the_hidden_key_loses(self):
        # With every bit decayed, the image is all zeros and every key fits it.
        game = ColdBootOracle(KEY, lambda: 0.0)
        self.assertEqual(game.image(), bytes(176))
        outcome = game.finish(bytes(16))
        self.assertFalse(outcome.won)
        self.assertEqual(outcome.record["full_schedule_consistent"], True)
        self.assertEqual(outcome.detail, kit.DETAIL_FITS_BUT_WRONG)

    def test_control_returning_the_first_image_bytes_loses(self):
        game = game_with()
        image = game.image()
        self.assertNotEqual(image[:16], KEY)
        self.assertFalse(game.finish(image[:16]).won)

    def test_answers_are_parsed_like_the_page(self):
        accepted = (KEY, bytearray(KEY), list(KEY), [float(b) for b in KEY])
        for answer in accepted:
            game = game_with()
            game.image()
            self.assertTrue(game.finish(answer).won, answer)
        refused = {
            "00": "must return 16 bytes, for example bytes(16), but it returned text (a str).",
            7: "but it returned a number.",
            True: "but it returned True or False.",
            "key": "but it returned text (a str).",
        }
        for answer, message in refused.items():
            with self.assertRaisesRegex(GameError, message.replace("(", r"\(").replace(")", r"\)")):
                game_with().finish(answer)
        with self.assertRaisesRegex(GameError, "but it returned a dict"):
            game_with().finish({"key": KEY})
        with self.assertRaisesRegex(GameError, r"Wrong length: recover\(oracle\) must be exactly 16 bytes \(1 block\), but you sent 15\."):
            game_with().finish(bytes(15))
        with self.assertRaisesRegex(GameError, "you sent 176"):
            game_with().finish(bytes(176))
        for bad in (True, 256, -1, 1.5, "a", [1]):
            with self.assertRaisesRegex(GameError, r"byte 15 is not a whole number from 0 to 255\."):
                game_with().finish([0] * 15 + [bad])

    def test_second_image_call_ends_the_game(self):
        game = game_with()
        game.image()
        with self.assertRaisesRegex(GameError, r"Over budget: this game allows 1 oracle call, and your program made call number 2 \(oracle\.image\)"):
            game.image()
        with self.assertRaisesRegex(GameError, "This game has ended"):
            game.finish(KEY)

    def test_a_game_is_judged_once(self):
        game = game_with()
        game.image()
        game.finish(KEY)
        with self.assertRaisesRegex(GameError, "This game has ended"):
            game.finish(KEY)


class RunnerTests(unittest.TestCase):
    def test_worked_solution_wins_and_starter_and_control_lose(self):
        self.assertNotEqual(CONTROL, SOLUTION)
        self.assertTrue(all(o.won for o in play(SOLUTION, [kit.create_game() for _ in range(5)])))
        self.assertFalse(any(o.won for o in play(STARTER, [kit.create_game() for _ in range(3)])))
        self.assertFalse(any(o.won for o in play(CONTROL, [kit.create_game() for _ in range(3)])))

    def test_worked_solution_is_fast_on_many_images(self):
        # The page stops a game after 4 seconds, and Python in the browser is
        # slower than here. On these 60 images an earlier version that searched
        # all four slices needed up to 5.6 seconds for one image; this one
        # needs well under 0.1 second.
        generator = random.Random(11)
        for _ in range(60):
            key = generator.randbytes(16)
            image = decay_schedule(expand_key(key), generator.random)
            started = time.perf_counter()
            self.assertEqual(_recover_image(image), key)
            self.assertLess(time.perf_counter() - started, 1.5)

    def test_program_sees_only_the_image_method(self):
        probes = {
            "oracle._key": "has no method '_key'",
            "oracle.judge(bytes(16))": "has no method 'judge'",
            "oracle.finish(bytes(16))": "has no method 'finish'",
        }
        for expression, message in probes.items():
            source = f"def recover(oracle):\n    oracle.image()\n    return {expression}\n"
            with self.assertRaisesRegex(GameStopped, message):
                play(source, [game_with()])

    def test_the_game_is_not_in_the_program_process(self):
        source = (
            "import gc, sys\n"
            "def recover(oracle):\n"
            "    image = oracle.image()\n"
            "    for item in gc.get_objects():\n"
            "        if type(item).__name__ == 'ColdBootOracle':\n"
            "            return item._key\n"
            "        if isinstance(item, dict) and isinstance(item.get('_key'), bytes) and isinstance(item.get('_image'), bytes):\n"
            "            return item['_key']\n"
            "    frame = sys._getframe()\n"
            "    while frame is not None:\n"
            "        for value in frame.f_locals.values():\n"
            "            if isinstance(getattr(value, '_key', None), bytes):\n"
            "                return value._key\n"
            "        frame = frame.f_back\n"
            "    return 'not found'\n"
        )
        with self.assertRaisesRegex(GameStopped, "but it returned text"):
            play(source, [game_with()])
        # The same search does find a game made in its own process.
        namespace = {}
        exec(source, namespace)
        here = game_with()
        found = namespace["recover"](here)
        self.assertIsInstance(found, bytes)
        self.assertEqual(len(found), 16)

    def test_caught_over_budget_error_still_ends_the_batch(self):
        source = (
            "def recover(oracle):\n"
            "    image = oracle.image()\n"
            "    try:\n"
            "        oracle.image()\n"
            "    except Exception:\n"
            "        pass\n"
            f"    return bytes.fromhex('{KEY.hex()}')\n"
        )
        with self.assertRaisesRegex(GameStopped, "Over budget"):
            play(source, [game_with()])

    def test_errors_and_time_limit_end_the_batch(self):
        cases = {
            "def recover(oracle):\n    raise ValueError('student boom')\n": "student boom",
            "def recover(oracle):\n    oracle.image()\n": "finished without returning anything",
            "def recover(oracle):\n    return 2**60\n": "too large to send",
            "import sys\ndef recover(oracle):\n    sys.exit(0)\n": "SystemExit",
        }
        for source, message in cases.items():
            with self.assertRaisesRegex(GameStopped, message):
                play(source, [game_with()])
        with Runner("def recover(oracle):\n    while True:\n        pass\n", time_limit=0.5) as runner:
            with self.assertRaisesRegex(GameStopped, "took longer than 0.5 seconds"):
                runner.play(game_with())

    def test_run_game_as_a_command(self):
        with tempfile.TemporaryDirectory() as folder:
            solution = subprocess.run(
                [sys.executable, str(ROOT / "run_game.py"), "--solution", str(ROOT / "solutions" / "schedule_recover.py"), "--trials", "3"],
                capture_output=True, text=True, timeout=120, cwd=folder,
            )
            self.assertEqual(solution.returncode, 0, solution.stdout + solution.stderr)
            self.assertIn("successes: 3/3", solution.stdout)
            cheat = pathlib.Path(folder) / "cheat.py"
            cheat.write_text("def recover(oracle):\n    oracle.image()\n    return oracle._key\n", encoding="utf-8")
            stopped = subprocess.run(
                [sys.executable, str(ROOT / "run_game.py"), "--solution", str(cheat), "--trials", "2"],
                capture_output=True, text=True, timeout=120, cwd=folder,
            )
            self.assertEqual(stopped.returncode, 1)
            self.assertIn("game 1 stopped", stopped.stdout)
            self.assertNotIn("WIN", stopped.stdout)


if __name__ == "__main__":
    unittest.main()
