# Cold Boot Python kit

Write `recover(oracle) -> bytes` and return the exact 16-byte AES-128 master
key. `oracle.image()` may be called once. It returns the 176-byte FIPS 197 key
schedule after independent one-way decay: every stored one-bit clears with
probability `0.20`, while stored zero-bits never become one.

Run the starter or reference solution locally:

```bash
python3 run_game.py --solution starters/recover.py --trials 1
python3 run_game.py --solution solutions/schedule_recover.py --trials 3
python3 -m unittest discover -s tests -v
```

The checker expands the returned key, requires every surviving image one-bit
to be present in the complete candidate schedule, and separately requires
exact equality with the hidden key. No plaintext or ciphertext is available.
The reference solution implements the AES key-schedule recurrence because it
is the subject being inspected; it does not implement AES encryption. Use the
`cryptography` package rather than hand-rolling AES if you extend the kit to
encrypt or decrypt data.
