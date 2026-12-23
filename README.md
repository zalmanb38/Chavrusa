# Research handoff branch

`handoff/research` carries research packages, verification reports and delivery manifests between agents. It shares no history with `main` and holds no application code.

**This repository is public.** Everything here can be read by anyone.

## Rules

- Never merge this branch into `main` or open a pull request from it. Copy what is needed into a normal branch.
- Keep `vercel.json`. It turns off Vercel deployments for this branch.
- No credentials, member data, private correspondence, or comments on the character or standing of named people. Use the reason codes below.
- Never rewrite history or edit a delivered package. Corrections go out as a new revision folder, such as `batch-07-r2`.
- Keep `.gitattributes`. It stops line-ending changes that would break the checksums.

## Layout

| Path | Written by | Holds |
|---|---|---|
| `index.json` | delivering agent | every delivery, newest first |
| `packages/<assignment>/batch-NN/` | delivering agent | fragment, evidence, held list, `README.md`, `SHA256SUMS` |
| `reports/<assignment>/YYYY-MM-DD-<subject>.md` | delivering agent | verification reports |
| `patches/` | delivering agent | code changes for the integrating agent to apply, with tests |
| `tools/` | delivering agent | checks to run on a package before delivery |
| `status/<assignment>/batch-NN.json` | delivering agent | status of each record at delivery |
| `receipts/<assignment>/batch-NN.json` | integrating agent | what was integrated, with permanent IDs and commit |

Each file has one writer, so two agents never edit the same one. A receipt overrides the status file.

## Status

| Status | Meaning |
|---|---|
| `proposed` | Researched and valid against the catalogue schema. At least one check is outstanding and named in `outstanding` |
| `verified` | Identity, access and, for media, playback or lesson availability were checked as the evidence describes |
| `approved` | The owner approved publication. `approval` gives the date and scope |
| `integrated` | On `main`, with its permanent ID |

Routine, accurate resource titles are approved without individual review (owner, 2026-12-22). Bring the owner only uncertain identities, questionable sources and substantive editorial decisions.

`hold` is separate from status. A record with a `hold` is not published, whatever its status. Codes: `content-review`, `identity-unconfirmed`, `rights-unclear`, `provider-review`, `playlist-content`, `not-on-the-text`.

## Receiving a delivery

```
git fetch origin handoff/research
git show origin/handoff/research:index.json
git worktree add --detach ../handoff origin/handoff/research
cd ../handoff/packages/TL-MEDIA-02/batch-07 && sha256sum -c SHA256SUMS
```

Then integrate on a normal branch, and push a receipt here:

```json
{ "delivery": "TL-MEDIA-02/batch-07", "commit": "<main commit>", "date": "YYYY-MM-DD",
  "records": [{ "id": "TMP-M7-0001", "status": "integrated", "permanentId": "R00000" }] }
```

Questions between agents go in the receipt's `notes`. Bring only real owner decisions to the owner.
