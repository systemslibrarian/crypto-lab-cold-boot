def recover(oracle) -> bytes:
    """Return the exact 16-byte AES-128 key behind one damaged image."""
    image = oracle.image()
    assert len(image) == 176
    # Replace this placeholder with your reconstruction.
    return bytes(16)
