# Kid Math RomM fork

This source tree is based on `rommapp/romm` tag `5.5.2` at commit
`5c58486bfbf647878f23812c6e1919d7b63fe6ed`. The upstream AGPL-3.0 license and
notices remain in this directory.

Kid Math changes add a full-screen question gate to the in-browser EmulatorJS
player, load the existing Vietnamese question bank, and add an optional
fullscreen teleport target to `RDialog` so the gate stays above EmulatorJS when
its canvas is fullscreen.

AI assistance was used to inspect the upstream architecture, write and adapt
the frontend changes, and create tests. The changes are intended for the
`tammech2103-star/kid-math` repository and are not an upstream RomM contribution.
The source for the network-served build is available in this repository.

No playable ROM or BIOS files are added by the Kid Math changes. RomM's small,
non-bootable upstream test fixtures remain under `backend/romm_test` and are
excluded from the production Docker build.
