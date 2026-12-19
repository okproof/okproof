# Tag text hash length

A tag may carry a hash of the criterion text: `[okproof:142.3#a1b2c3d4]`.
New tags (`okproof tag-hash <id>`, the VS Code extension) write 8 hex digits.
Tags with the older 4-digit hash (`#a1b2`) are still read; each is compared at its own
length, so existing tests keep working. A reworded criterion changes the hash, and the
gate and lint report `criterion text changed since this test was tagged`.
