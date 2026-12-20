---
"notetaker": patch
---

Reject parent-child cycles on note create/update: a note can no longer be made a child of itself or of any of its own
descendants (422 with a clear error). Valid reparenting, subtree moves, and detach (parentId null) are unaffected.
