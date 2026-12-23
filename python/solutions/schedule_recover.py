"""Worked solution: recover the AES-128 key from one damaged expanded key.

The image is the 176-byte expanded key (FIPS 197) after decay: a stored 1 bit
may read as 0, but a stored 0 bit never reads as 1. So the true byte always
has every 1 bit that the image byte shows. This is the "hard test".

The expanded key repeats the same information many times. The search uses
that redundancy. It never sees plaintext, ciphertext, the key or the clean
expanded key: only the image.

1. A slice is four key bytes and the bytes that they lead to in the later
   round keys. Search one slice through all ten round keys. In each round it
   needs one byte from the next slice, so try every value of that byte, and
   keep the chains that pass the hard test on every image byte they touch.
2. Then the slice at position - 1 follows almost for free: the byte that it
   needs from this slice is now known. Find the other three slices this way,
   one after another.
3. Join the four slices into a key, expand it, and return it only if its
   whole expansion passes the hard test on all 176 bytes.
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


# Byte `position` (0 to 3) of word 0, 1, 2 or 3 of round key `round_index`,
# as an index into the 176-byte schedule.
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
    """Every byte that passes the hard test: it has each 1 bit of `observed`."""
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
    """Step 1: every chain of one slice that passes the hard test.

    The slice holds a, b and c (byte `position` of words 0, 1, 2) and d (byte
    `position + 1` of word 3). In each round, a, b and c follow from the
    round before. The new d needs a byte of the next slice, so the search
    tries every d that passes the hard test and keeps the ones whose a, b and
    c pass it too.
    """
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
        if cache_key in pair_cache:
            return pair_cache[cache_key]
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


def _slice_weight(image: bytes, position: int) -> int:
    """How many 1 bits survive in the seven image bytes that step 1 tests
    first. More surviving 1 bits leave fewer candidates to try."""
    neighbour = (position + 1) % 4
    indexes = (
        _a(position, 0), _b(position, 0), _c(position, 0), _d(neighbour, 0),
        _a(position, 1), _b(position, 1), _c(position, 1),
    )
    return sum(image[index].bit_count() for index in indexes)


def _follow(image: bytes, first: int, indexes, step):
    """Follow one byte through the 11 round keys: value_r = step(value_(r-1), r).
    Return the 11 values, or None at the first one that fails the hard test."""
    values = [first]
    for round_index in range(1, 11):
        value = step(values[-1], round_index)
        if image[indexes[round_index]] & ~value:
            return None
        values.append(value)
    return values


def _derive_slice(image: bytes, position: int, neighbour_c: bytes):
    """Step 2: find slice `position` when slice `position + 1` is known.

    In every round, d_r = d_(r-1) XOR c_r of slice `position + 1`. So the
    whole d chain follows from d_0, and then a, b and c follow from a_0, b_0
    and c_0. Each first byte is one loop over at most 256 values, and the
    hard test on 11 image bytes leaves almost always one of them.
    """
    neighbour = (position + 1) % 4
    rcon = RCON if position == 0 else (0,) * 10
    rounds = range(11)
    d_indexes = [_d(neighbour, r) for r in rounds]
    a_indexes = [_a(position, r) for r in rounds]
    b_indexes = [_b(position, r) for r in rounds]
    c_indexes = [_c(position, r) for r in rounds]

    found = []
    for d0 in _candidates(image[d_indexes[0]]):
        d = _follow(image, d0, d_indexes, lambda before, r: before ^ neighbour_c[r])
        if d is None:
            continue
        for a0 in _candidates(image[a_indexes[0]]):
            a = _follow(image, a0, a_indexes, lambda before, r: before ^ SBOX[d[r - 1]] ^ rcon[r - 1])
            if a is None:
                continue
            for b0 in _candidates(image[b_indexes[0]]):
                b = _follow(image, b0, b_indexes, lambda before, r: before ^ a[r])
                if b is None:
                    continue
                for c0 in _candidates(image[c_indexes[0]]):
                    c = _follow(image, c0, c_indexes, lambda before, r: before ^ b[r])
                    if c is None:
                        continue
                    found.append((bytes((a0, b0, c0, d0)), bytes(d[:10]), bytes(c)))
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
    # Step 1 is the slow part, so run it on one slice only: the slice whose
    # image kept the most 1 bits, because it has the fewest candidates.
    start = max(range(4), key=lambda position: _slice_weight(image, position))
    picks = [None] * 4

    def walk(steps: int):
        position = (start - steps) % 4
        if steps == 4:
            # Back at the first slice: its d chain must fit the c chain of
            # slice start + 1, which was the last one found.
            if not _neighbour_agrees(picks[start], picks[(start + 1) % 4]):
                return None
            key = _assemble(picks)
            # Step 3: the whole expansion must pass the hard test.
            return key if _contains_image(_expand_key(key), image) else None
        if steps == 0:
            options = _search_slice(image, start)
        else:
            options = _derive_slice(image, position, picks[(position + 1) % 4][2])
        for candidate in options:
            picks[position] = candidate
            answer = walk(steps + 1)
            if answer is None:
                continue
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
