This is the Blood port of the Ômega Notes core (`apps/desktop/backend`).

Migration starts with the `notes` module only. Keep the on-disk `.omega` JSON format
compatible with the Rust backend; tests here must prove read/write parity before a
command is wired to the bridge.

Run `blood check` and `blood test` after edits.
