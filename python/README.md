# Cold Boot Python kit

The same Challenge as on the page, for your own computer. You need Python 3.10
or newer and nothing else.

## Start here

Open `starters/recover.py`, write your attack where it says `TODO`, and run it
from this folder:

```bash
python3 run_game.py --solution starters/recover.py --trials 10
```

The worked solution is in `solutions/schedule_recover.py`. Try it after your
own attempt:

```bash
python3 run_game.py --solution solutions/schedule_recover.py --trials 20
```

## The game

- Every game draws a new random 16-byte AES-128 key and expands it to the
  176-byte expanded key of FIPS 197 (11 round keys of 16 bytes).
- Then the expanded key decays: each 1 bit becomes 0 with probability 0.20,
  and a 0 bit never becomes 1. This damaged copy is the image.
- Your program is `def recover(oracle) -> bytes:`. It may call
  `oracle.image()` once. That returns the 176-byte image. There is no
  plaintext, no ciphertext, no key and no clean expanded key.
- Return exactly 16 bytes: the key, in the same byte order as the first 16
  bytes of the expanded key. A list of 16 whole numbers from 0 to 255 is
  accepted too.

## How to win

The game expands your key and checks that the expansion has every 1 bit that
the image shows, on all 176 bytes. It also checks that your key is exactly the
hidden key. You win only when both hold.

A wrong key is a loss. A second `image()` call, an answer of the wrong type or
length, an error in your program, or more than 4 seconds in one game ends the
batch as an error, never as a win, even when your program catches the error.

The starter returns 16 zero bytes and loses. Returning the first 16 image
bytes unchanged is right only when no key bit decayed, about 1 game in
700,000. The worked solution should win every game.

## What is in the kit

- `oracle.py`: the game. It decides every answer as the page does.
- `run_game.py`: runs your program in a separate Python process, so your
  program sees only `oracle.image()`, as on the page, and prints the result of
  each game and the success rate with its Wilson 95% interval.
- `starters/recover.py`: the starter from the page.
- `solutions/schedule_recover.py`: the worked solution from the page.
- `labkit/helpers.py`: the byte helpers that the page also offers
  (`hex`, `xor`, `blocks`, `concat`, `equal`, `complement`, `fill`).
- `fixtures/recovery-vector.json`: one image that the page and the kit both
  reproduce.
- `tests/`: the kit's own tests. Run them with
  `python3 -m unittest discover -s tests -v`.

This is a toy decay model for a classroom game. It shows nothing about the
security of AES or of a real computer.
