import random
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from oracle import ColdBootOracle, decay_schedule
from solutions.schedule_recover import _expand_key, recover


class ColdBootKitTests(unittest.TestCase):
    def test_fips_197_appendix_a1_schedule_edges(self):
        key = bytes.fromhex("2b7e151628aed2a6abf7158809cf4f3c")
        schedule = _expand_key(key)
        self.assertEqual(schedule[16:20].hex(), "a0fafe17")
        self.assertEqual(schedule[-4:].hex(), "b6630ca6")

    def test_deterministic_one_way_image_is_recovered(self):
        key = bytes.fromhex("000102030405060708090a0b0c0d0e0f")
        generator = random.Random(0x434F4C44)
        oracle = ColdBootOracle(key, generator.random)
        candidate = recover(oracle)
        self.assertEqual(oracle.judge(candidate), (True, True))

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
        image = decay_schedule(_expand_key(key), fixture_random)
        self.assertEqual(image.hex(), fixture["image_hex"])

    def test_decay_never_creates_a_one_bit(self):
        schedule = _expand_key(bytes(range(16)))
        generator = random.Random(7)
        image = decay_schedule(schedule, generator.random)
        self.assertTrue(all(observed & ~stored == 0 for stored, observed in zip(schedule, image)))

    def test_random_wrong_key_fails_exact_match(self):
        key = bytes(range(16))
        oracle = ColdBootOracle(key, lambda: 0.99)
        oracle.image()
        self.assertEqual(oracle.judge(bytes(16))[0], False)

    def test_image_budget_fails_closed(self):
        oracle = ColdBootOracle(bytes(16), lambda: 0.99)
        oracle.image()
        with self.assertRaisesRegex(RuntimeError, "Over budget"):
            oracle.image()


if __name__ == "__main__":
    unittest.main()
