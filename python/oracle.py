"""The Cold Boot Challenge game for your own computer. It decides like the page.

Each game draws a fresh 16-byte AES-128 key with `secrets`, expands it to the
176-byte expanded key of FIPS 197, and makes one damaged copy, the image:
every stored 1 bit reads as 0 with probability 0.20, and a stored 0 bit never
reads as 1. Your program may call image() once. It wins when it returns the
exact 16-byte key.

run_game.py runs your program in a separate Python process. Your program
gets only the method image(), never this object.
"""

import secrets
from collections.abc import Callable
from dataclasses import dataclass, field


EXERCISES = ("cold-boot-key-recovery",)
KEY_BYTES = 16
SCHEDULE_BYTES = 176
D0 = 0.20
D1 = 0.0
IMAGE_CALLS = 1
WHERE = "recover(oracle)"

TITLE_WON = "AES-128 key recovered"
TITLE_LOST = "Candidate key rejected"
DETAIL_WON = (
    "Your key is exactly this game's hidden key, and its full expansion has every 1 bit "
    "that survived in the damaged image."
)
DETAIL_CONTRADICTS = (
    "Your key is wrong: its expanded key has a 0 bit where the damaged image still shows a 1, "
    "and decay never turns a 0 into a 1."
)
DETAIL_FITS_BUT_WRONG = (
    "Your key fits the damaged image, but it is not this game's hidden key."
)


class GameError(Exception):
    """A broken rule. The game ends as an error, never as a win or a loss."""


@dataclass(frozen=True)
class Outcome:
    won: bool
    title: str
    detail: str
    record: dict = field(default_factory=dict)


# FIPS 197, section 5.2. Written here again, apart from the worked solution,
# so that the judge does not depend on the file a student may edit.
_RCON = (0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1B, 0x36)


def _sbox() -> bytes:
    def multiply(x: int, y: int) -> int:
        product = 0
        while y:
            if y & 1:
                product ^= x
            x = ((x << 1) ^ 0x11B) if x & 0x80 else (x << 1)
            y >>= 1
        return product

    table = bytearray(256)
    for value in range(256):
        inverse = next((y for y in range(1, 256) if multiply(value, y) == 1), 0)
        out = 0x63
        for shift in range(5):
            out ^= ((inverse << shift) | (inverse >> (8 - shift))) & 0xFF
        table[value] = out
    return bytes(table)


_SBOX = _sbox()


def expand_key(key: bytes) -> bytes:
    """The 176-byte AES-128 expanded key: 44 words of 4 bytes."""
    if len(key) != KEY_BYTES:
        raise ValueError("AES-128 key must contain 16 bytes")
    words = [list(key[4 * i : 4 * i + 4]) for i in range(4)]
    for i in range(4, 44):
        temp = list(words[i - 1])
        if i % 4 == 0:
            temp = temp[1:] + temp[:1]
            temp = [_SBOX[b] for b in temp]
            temp[0] ^= _RCON[i // 4 - 1]
        words.append([x ^ y for x, y in zip(words[i - 4], temp)])
    return bytes(b for word in words for b in word)


def decay_schedule(schedule: bytes, random_float: Callable[[], float]) -> bytes:
    """Read the schedule back through one-way decay, bit 0 first in each byte."""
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


def contains_image(schedule: bytes, image: bytes) -> bool:
    """True when the schedule has every 1 bit that the image shows."""
    return all(observed & ~stored == 0 for stored, observed in zip(schedule, image, strict=True))


def _kind(value) -> str:
    if isinstance(value, bool):
        return "True or False"
    if isinstance(value, str):
        return "text (a str)"
    if isinstance(value, (int, float)):
        return "a number"
    if isinstance(value, dict):
        return "a dict"
    return type(value).__name__


def parse_key(raw) -> bytes:
    """The page's rule for the answer, with the page's messages.

    The answer arrives as plain Python values, as on the page: bytes, a list
    of numbers, a str, a number, True or False, or a dict. bytes and a list of
    16 whole numbers from 0 to 255 are accepted.
    """
    if isinstance(raw, (bytes, bytearray)):
        values = list(raw)
    elif isinstance(raw, list):
        values = []
        for index, item in enumerate(raw):
            # As on the page: 7 and 7.0 are whole numbers; True and 7.5 are not.
            whole = (isinstance(item, int) and not isinstance(item, bool)) or (
                isinstance(item, float) and item.is_integer()
            )
            if not whole or not 0 <= item <= 255:
                raise GameError(f"{WHERE}: byte {index} is not a whole number from 0 to 255.")
            values.append(int(item))
    else:
        raise GameError(f"{WHERE} must return 16 bytes, for example bytes(16), but it returned {_kind(raw)}.")
    if len(values) != KEY_BYTES:
        raise GameError(
            f"Wrong length: {WHERE} must be exactly {KEY_BYTES} bytes (1 block), but you sent {len(values)}."
        )
    return bytes(values)


class ColdBootOracle:
    """One game. Make a fresh one for every game."""

    def __init__(self, key: bytes | None = None, random_float: Callable[[], float] | None = None):
        self._key = key if key is not None else secrets.token_bytes(KEY_BYTES)
        if not isinstance(self._key, bytes) or len(self._key) != KEY_BYTES:
            raise ValueError("AES-128 key must contain 16 bytes")
        self._image = decay_schedule(expand_key(self._key), random_float or _unit_float)
        self._calls = 0
        self._ended = False

    def _check_open(self):
        if self._ended:
            raise GameError("This game has ended. Start a fresh game.")

    def image(self, *ignored) -> bytes:
        """The damaged 176-byte image. Arguments are ignored, as on the page."""
        self._check_open()
        self._calls += 1
        if self._calls > IMAGE_CALLS:
            self._ended = True
            raise GameError(
                f"Over budget: this game allows {IMAGE_CALLS} oracle call, and your program made "
                f"call number {self._calls} (oracle.image). The game ends as an error, never a win."
            )
        return bytes(self._image)

    def judge(self, candidate: bytes) -> tuple[bool, bool]:
        """(exact key, whole expansion contains the image) for a 16-byte key."""
        if not isinstance(candidate, bytes) or len(candidate) != KEY_BYTES:
            raise TypeError("recover(oracle) must return exactly 16 bytes")
        return secrets.compare_digest(candidate, self._key), contains_image(expand_key(candidate), self._image)

    def finish(self, raw) -> Outcome:
        """Judge the answer once. A malformed answer raises GameError."""
        self._check_open()
        self._ended = True
        candidate = parse_key(raw)
        exact, consistent = self.judge(candidate)
        won = consistent and exact
        if won:
            detail = DETAIL_WON
        elif not consistent:
            detail = DETAIL_CONTRADICTS
        else:
            detail = DETAIL_FITS_BUT_WRONG
        return Outcome(
            won=won,
            title=TITLE_WON if won else TITLE_LOST,
            detail=detail,
            record={
                "exact_match": exact,
                "full_schedule_consistent": consistent,
                "image_bytes": SCHEDULE_BYTES,
                "key_bytes": KEY_BYTES,
                "decay_d0": D0,
                "decay_d1": D1,
                "image_calls": IMAGE_CALLS,
            },
        )


def create_game(exercise: str = EXERCISES[0]) -> ColdBootOracle:
    if exercise not in EXERCISES:
        raise ValueError(f"unknown exercise {exercise!r}; this kit has {', '.join(EXERCISES)}")
    return ColdBootOracle()


def _unit_float() -> float:
    return secrets.randbits(53) / 2**53
