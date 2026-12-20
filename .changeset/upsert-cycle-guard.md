---
"notetaker": patch
---

Close the cycle-guard hole in PUT /notes (upsert): updating an existing note via upsert can no longer make it a child of
itself or of any of its own descendants (422). Fresh inserts and valid reparents are unaffected.
