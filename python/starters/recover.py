def recover(oracle) -> bytes:
    """Return the exact 16-byte AES-128 key behind one damaged image."""
    image = oracle.image()  # 176 bytes: round key 0 (the key itself), then round keys 1 to 10
    round_keys = [image[16 * r : 16 * r + 16] for r in range(11)]
    print("damaged key bytes:", round_keys[0].hex())
    # A 1 bit in the image was a 1 in memory too. A 0 bit may have decayed from a 1.
    # TODO: use the AES-128 key expansion to find the exact key.
    return bytes(16)  # 16 bytes, in the same order as the first 16 image bytes
