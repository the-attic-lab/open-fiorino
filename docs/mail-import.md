# Statements from a mailbox

OpenFiorino reads one folder of your mailbox over IMAP, read-only, and imports attachments from the bank and the broker. It has no forwarding address of its own: there is no mail server on a home server.

## Turning it on

| Server setting | Meaning |
|---|---|
| `OPENFIORINO_SECRET_KEY` or `OPENFIORINO_SECRET_KEY_FILE` | a key of at least 32 characters that encrypts passwords; without it the mailbox and the vault are off |
| `MAIL_ALLOW_INTERNAL` | mail servers inside the server's network, such as `mail.home.arpa:993,10.0.0.5`; otherwise they are refused |
| `MAIL_CHECK_MINUTES` | how often mailboxes are checked (30 by default, `0` turns it off; "Check now" always works) |

A changed key makes saved passwords unreadable: type them again.

## How it works

1. On Import you give the server, login, password (best an app password), folder and allowed senders. Saving first checks the connection.
2. OpenFiorino opens the folder with `EXAMINE` and fetches with `BODY.PEEK`, so it marks nothing as read and removes nothing.
3. The first check takes mail of the last 31 days, later ones only new mail (by UID). At most 50 at a time.
4. Every message gets a state and a reason.

| State | When |
|---|---|
| Added | at least one file added operations |
| Already there | all operations were there, or the same message (Message-ID) came again |
| Waits for a password | a PDF with a password and none in the vault fits; a new password gives it another try |
| Not recognized | an unknown PDF or CSV layout; nothing is added |
| Skipped | no attachments, or none in CSV, MT940, XLSX or PDF |
| Refused | a sender outside the list or a limit exceeded; the content is not fetched |
| Error | a file could not be saved, for example it belongs to another person's account |

## Files

- CSV: first as a bank statement, and with an unknown layout as a broker history.
- MT940 (`.sta`, `.mt940`, `.940`, `.txt`): a bank statement.
- XLSX: a broker history.
- PDF: the text, then the confirmation layouts of adapters that have them; today only XTB (below).
- Limits: a message up to 25 MB, at most 10 files, each up to 10 MB; a PDF up to 20 pages, read in a separate process for at most 15 s and 256 MB of memory.
- The same parsers refuse duplicates as with an uploaded file.

## Password vault for PDF files

- A password has a name and optionally a sender (address or domain). Without one it is tried with every message.
- Passwords are encrypted with AES-256-GCM. They never return to the browser, the export or the logs.
- Everyone has their own mailbox and vault; the household does not see them.

## XTB trade confirmation in PDF (on trial)

> The layout follows public information, without real samples. It may not fit files from an account.

A PDF is recognized when its text has "XTB" and the line "Potwierdzenie zawarcia transakcji", with fields as `Label: value`:

| Label | Example | Notes |
|---|---|---|
| Numer rachunku | 1000001 | the account in OpenFiorino, as in the history file |
| Numer zlecenia | 555001 | the key against duplicates |
| Instrument | PKN.PL | symbol |
| Strona (or Typ) | Kupno / Sprzedaż | purchase / sale |
| Data wykonania | 17.12.2026 10:14:03 | |
| Wolumen (or Liczba) | 12 | |
| Kurs (or Cena) | 64,30 | |
| Prowizja | 0,00 | optional |
| Wartość | 771,60 | |
| Waluta | PLN | account currency |

A purchase is saved as `-(value + commission)`, a sale as `value − commission`. When you later upload the xStation history, the same trades from the file replace those from mail.
