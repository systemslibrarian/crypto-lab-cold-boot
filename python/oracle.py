"""Home-practice oracle matching the browser's Cold Boot Challenge."""

import secrets
from collections.abc import Callable

from solutions.schedule_recover import _expand_key


KEY_BYTES = 16
SCHEDULE_BYTES = 176
D0 = 0.20
D1 = 0.0


def decay_schedule(schedule: bytes, random_float: Callable[[], float]) -> bytes:
    if len(schedule) != SCHEDULE_BYTES:
        raise ValueError("schedule must contain 176 bytes")
    image = bytearray(SCHEDULE_BYTES)
    for index, stored_byte in enumerate(schedule):
        output = 0
        for bit in range(8):
            stored = (stored_byte >> bit) & 1
            flips = random_float() < (D0 if stored else D1)
            output |= (0 if flips else stored) << bit
        image[index] = output
    return bytes(image)


class ColdBootOracle:
    def __init__(self, key: bytes | None = None, random_float: Callable[[], float] | None = None):
        self._key = key if key is not None else secrets.token_bytes(KEY_BYTES)
        if len(self._key) != KEY_BYTES:
            raise ValueError("AES-128 key must contain 16 bytes")
        self._image = decay_schedule(_expand_key(self._key), random_float or _unit_float)
        self._calls = 0

    def image(self) -> bytes:
        self._calls += 1
        if self._calls > 1:
            raise RuntimeError("Over budget: image() may be called once")
        return bytes(self._image)

    def judge(self, candidate: bytes) -> tuple[bool, bool]:
        if not isinstance(candidate, bytes) or len(candidate) != KEY_BYTES:
            raise TypeError("recover(oracle) must return exactly 16 bytes")
        schedule = _expand_key(candidate)
        consistent = all(observed & ~stored == 0 for stored, observed in zip(schedule, self._image))
        return candidate == self._key, consistent


def _unit_float() -> float:
    return secrets.randbits(53) / 2**53
