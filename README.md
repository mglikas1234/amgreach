# AMGReach

Πρωτότυπο πλατφόρμας παραγγελιών φαγητού και καφέ με AI Agents για Νέα Ερυθραία, Νέα Κηφισιά, Κηφισιά και Εκάλη.

| Σελίδα | Τι είναι |
|---|---|
| `index.html` | Εφαρμογή πελάτη |
| `courier.html` | Εφαρμογή διανομέα |
| `store.html` | Κονσόλα καταστήματος (μία ιδιωτική σελίδα ανά κατάστημα) |
| `ops.html` | Κονσόλα διαχείρισης AMGReach |
| `test.html` | Πάγκος δοκιμής με τις τέσσερις εφαρμογές και αυτόματη δοκιμή |
| `apps.html` | Σελίδα με όλες τις εφαρμογές και τους λογαριασμούς επίδειξης |

## Δημοσίευση με GitHub Pages
Settings → Pages → Build and deployment → Source: **Deploy from a branch**, Branch: **main**, φάκελος **/(root)** → Save.
Σε 1–2 λεπτά το site είναι στο `https://<όνομα-χρήστη>.github.io/<όνομα-repo>/`.

## Εγγραφή με Gmail
Βάλτε το Google OAuth Client ID στο `config.js` και προσθέστε στο Google Cloud Console ως «Authorized JavaScript origin» το `https://<όνομα-χρήστη>.github.io`.

## Περιορισμοί πρωτοτύπου
Πληρωμές, SMS και email είναι προσομοίωση. Οι εφαρμογές συγχρονίζονται μόνο μέσα στον ίδιο browser· για πραγματική χρήση σε διαφορετικά κινητά χρειάζεται server (π.χ. Firebase ή Supabase).
