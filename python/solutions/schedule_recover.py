"""Reference recovery for the one-way AES-128 schedule Challenge.

The search is organized exactly around the public FIPS 197 recurrence. It
never receives plaintext, ciphertext, the pristine schedule, or the key.
"""

from functools import lru_cache


RCON = (1, 2, 4, 8, 16, 32, 64, 128, 27, 54)


def _xtime(value: int) -> int:
    shifted = (value << 1) & 0xFF
    return shifted ^ 0x1B if value & 0x80 else shifted


def _sbox_table() -> bytes:
    antilog = [0] * 256
    log = [0] * 256
    value = 1
    for index in range(255):
        antilog[index] = value
        log[value] = index
        value ^= _xtime(value)
    out = bytearray(256)
    for item in range(256):
        inverse = 0 if item == 0 else antilog[(255 - log[item]) % 255]
        acc = inverse
        rotated = inverse
        for _ in range(4):
            rotated = ((rotated << 1) | (rotated >> 7)) & 0xFF
            acc ^= rotated
        out[item] = acc ^ 0x63
    return bytes(out)


SBOX = _sbox_table()


def _a(position: int, round_index: int) -> int:
    return 16 * round_index + position


def _b(position: int, round_index: int) -> int:
    return 16 * round_index + 4 + position


def _c(position: int, round_index: int) -> int:
    return 16 * round_index + 8 + position


def _d(position: int, round_index: int) -> int:
    return 16 * round_index + 12 + position


@lru_cache(maxsize=256)
def _candidates(observed: int) -> tuple[int, ...]:
    """Bytes containing every one-bit in the one-way-decayed observation."""
    values = [value for value in range(256) if observed & ~value == 0]
    values.sort(key=lambda value: (value & ~observed).bit_count())
    return tuple(values)


def _expand_key(key: bytes) -> bytes:
    schedule = bytearray(176)
    schedule[:16] = key
    for word in range(4, 44):
        out = word * 4
        previous = (word - 1) * 4
        four_back = (word - 4) * 4
        t0, t1, t2, t3 = schedule[previous : previous + 4]
        if word % 4 == 0:
            t0, t1, t2, t3 = (
                SBOX[t1] ^ RCON[word // 4 - 1],
                SBOX[t2],
                SBOX[t3],
                SBOX[t0],
            )
        schedule[out] = schedule[four_back] ^ t0
        schedule[out + 1] = schedule[four_back + 1] ^ t1
        schedule[out + 2] = schedule[four_back + 2] ^ t2
        schedule[out + 3] = schedule[four_back + 3] ^ t3
    return bytes(schedule)


def _search_slice(image: bytes, position: int):
    neighbour = (position + 1) % 4
    is_core = position == 0
    a_chain = [0] * 11
    b_chain = [0] * 11
    c_chain = [0] * 11
    d_chain = [0] * 10
    found = []
    pair_cache = {}

    def pairs(slot: int, own: int, xor_observed: int, known: int):
        cache_key = (slot, known)
        cached = pair_cache.get(cache_key)
        if cached is not None:
            return cached
        values = tuple(
            value for value in _candidates(own) if xor_observed & ~(value ^ known) == 0
        )
        pair_cache[cache_key] = values
        return values

    def extend(round_index: int):
        if round_index == 11:
            found.append(
                (
                    bytes((a_chain[0], b_chain[0], c_chain[0], d_chain[0])),
                    bytes(d_chain),
                    bytes(c_chain),
                )
            )
            return

        d_index = _d(neighbour, round_index - 1)
        c_index_neighbour = _c(neighbour, round_index - 1)
        guesses = pairs(
            round_index,
            image[d_index],
            image[c_index_neighbour],
            d_chain[round_index - 2],
        )
        image_a = image[_a(position, round_index)]
        image_b = image[_b(position, round_index)]
        image_c = image[_c(position, round_index)]
        rcon = RCON[round_index - 1] if is_core else 0
        for guess in guesses:
            a_value = a_chain[round_index - 1] ^ SBOX[guess] ^ rcon
            if image_a & ~a_value:
                continue
            b_value = b_chain[round_index - 1] ^ a_value
            if image_b & ~b_value:
                continue
            c_value = c_chain[round_index - 1] ^ b_value
            if image_c & ~c_value:
                continue
            d_chain[round_index - 1] = guess
            a_chain[round_index] = a_value
            b_chain[round_index] = b_value
            c_chain[round_index] = c_value
            extend(round_index + 1)

    key_a = _a(position, 0)
    key_b = _b(position, 0)
    key_c = _c(position, 0)
    key_d = _d(neighbour, 0)
    round_a = _a(position, 1)
    round_b = _b(position, 1)
    round_c = _c(position, 1)
    rcon = RCON[0] if is_core else 0

    for first in _candidates(image[key_a]):
        for fourth in _candidates(image[key_d]):
            a1 = first ^ SBOX[fourth] ^ rcon
            if image[round_a] & ~a1:
                continue
            for second in pairs(11, image[key_b], image[round_b], a1):
                b1 = second ^ a1
                for third in pairs(12, image[key_c], image[round_c], b1):
                    c1 = third ^ b1
                    a_chain[0], b_chain[0], c_chain[0], d_chain[0] = first, second, third, fourth
                    a_chain[1], b_chain[1], c_chain[1] = a1, b1, c1
                    extend(2)
    return found


def _neighbour_agrees(owner, neighbour) -> bool:
    owner_d = owner[1]
    neighbour_c = neighbour[2]
    return all((owner_d[round_index - 1] ^ neighbour_c[round_index]) == owner_d[round_index]
               for round_index in range(1, 10))


def _assemble(picks) -> bytes:
    key = bytearray(16)
    for position, pick in enumerate(picks):
        key_bytes = pick[0]
        key[_a(position, 0)] = key_bytes[0]
        key[_b(position, 0)] = key_bytes[1]
        key[_c(position, 0)] = key_bytes[2]
        key[_d((position + 1) % 4, 0)] = key_bytes[3]
    return bytes(key)


def _contains_image(schedule: bytes, image: bytes) -> bool:
    return all(observed & ~candidate == 0 for candidate, observed in zip(schedule, image))


def _recover_image(image: bytes) -> bytes:
    lists = [_search_slice(image, position) for position in range(4)]
    if any(not values for values in lists):
        raise ValueError("no key-schedule slice survived the image constraints")
    picks = [None] * 4

    def walk(position: int):
        if position == 4:
            if not _neighbour_agrees(picks[3], picks[0]):
                return None
            key = _assemble(picks)
            return key if _contains_image(_expand_key(key), image) else None
        for candidate in lists[position]:
            picks[position] = candidate
            if position and not _neighbour_agrees(picks[position - 1], candidate):
                continue
            answer = walk(position + 1)
            if answer is not None:
                return answer
        return None

    answer = walk(0)
    if answer is None:
        raise ValueError("no complete AES-128 schedule is consistent with the image")
    return answer


def recover(oracle) -> bytes:
    image = bytes(oracle.image())
    if len(image) != 176:
        raise ValueError("image() must return the 176-byte AES-128 expanded-key image")
    return _recover_image(image)
