# Patches to Simile's run-time code

*File: tools/engine/patches/README.md*

None at present: since Simile 7.5.2 (2026-12-09), Jasper's source has both
fixes that used to be here (`fileparam-virtual-destructor.patch`,
`varparam-inheritseries.patch`; his commit `0d9847d4`). A new fix goes here
as `<what-it-fixes>.patch`, as `../MAINTAINING.md` says; `build-runtime.sh`
applies every `*.patch` in name order, and skips this folder when it has none.
